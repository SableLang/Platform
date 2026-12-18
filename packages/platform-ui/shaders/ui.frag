#version 450
#extension GL_EXT_samplerless_texture_functions : require

// A quad's pixels. Colours are premultiplied and sRGB-encoded, as the
// software canvas composes them. Rectangles are (left, top, right, bottom),
// radii (top left, top right, bottom right, bottom left), all in the
// window's pixels.
//
// params.x says what is drawn:
//   0  outer less inner, filled: a box, or the ring between two
//   1  coverage from the atlas, at the pixel plus inner.xy
//   2  an image in outer, its texel at (pixel - outer.xy) * inner.xy +
//      inner.zw; params.y is 1 for bilinear and 0 for the nearest
//   3  a picture drawn elsewhere, texel for pixel, at the pixel plus
//      inner.xy; params.y is 1 to give linear colour, for a target that
//      encodes what it is given, and params.z 1 to cover it with the atlas
//      at the pixel plus inner.zw
//   4  a shadow: outer is the shape it is cast by, params.y the blur's
//      sigma, inner the box; params.z is 1 for an inset one and params.w 1
//      for one left out of the box
//   5  a step of a Gaussian blur, across for params.z 0 and down for 1:
//      params.y is its sigma, params.w how far its kernel reaches and
//      inner.z what its weights add up to; the image is read at the pixel
//      plus inner.xy, and nothing past outer but its edge pixels again
//   6  a colour matrix on the image's straight colour at the pixel plus
//      params.yz, its rows outer, outer_radii, inner and inner_radii and its
//      offsets colour, each channel clamped

layout(location = 0) in vec2 pixel;
layout(location = 1) flat in vec4 colour;
layout(location = 2) flat in vec4 params;
layout(location = 3) flat in vec4 outer;
layout(location = 4) flat in vec4 outer_radii;
layout(location = 5) flat in vec4 inner;
layout(location = 6) flat in vec4 inner_radii;
layout(location = 7) flat in vec4 clip;
layout(location = 8) flat in vec4 round_clip;
layout(location = 9) flat in vec4 round_radii;

layout(set = 0, binding = 0) uniform texture2D atlas;
layout(set = 0, binding = 1) uniform texture2D image;
layout(set = 0, binding = 2) uniform sampler smooth_sampler;

layout(location = 0) out vec4 target;

// How much of the pixel round p is inside the rectangle.
float area(vec2 p, vec4 r) {
    vec2 d = max(min(p + 0.5, r.zw) - max(p - 0.5, r.xy), vec2(0.0));
    return d.x * d.y;
}

// The coverage of a rounded corner whose circle is of this radius and
// centre, for a pixel in the corner's square; out points to the corner.
float corner(float covered, vec2 p, vec2 centre, vec2 out_, float radius) {
    vec2 d = (p - centre) * out_;
    if (radius > 0.0 && d.x > 0.0 && d.y > 0.0) {
        return min(covered, clamp(radius - length(d) + 0.5, 0.0, 1.0));
    }

    return covered;
}

float cover(vec2 p, vec4 r, vec4 radii) {
    float c = area(p, r);
    if (c <= 0.0) {
        return 0.0;
    }

    c = corner(c, p, r.xy + radii.x, vec2(-1.0, -1.0), radii.x);
    c = corner(c, p, vec2(r.z - radii.y, r.y + radii.y), vec2(1.0, -1.0), radii.y);
    c = corner(c, p, r.zw - radii.z, vec2(1.0, 1.0), radii.z);
    c = corner(c, p, vec2(r.x + radii.w, r.w - radii.w), vec2(-1.0, 1.0), radii.w);
    return c;
}

// The integral of a Gaussian of sigma 1/sqrt(2) up to x, from 0 to 1.
vec2 below(vec2 x) {
    vec2 s = sign(x);
    vec2 a = abs(x);
    vec2 t = 1.0 + (0.278393 + (0.230389 + (0.000972 + 0.078108 * a) * a) * a) * a;
    t *= t;
    return 0.5 + 0.5 * (s - s / (t * t));
}

// How far in a side is at a height, for its two corners.
float inset(float y, vec4 r, float top, float bottom) {
    float up = r.y + top - y;
    if (top > 0.0 && up > 0.0) {
        return top - sqrt(max(top * top - up * up, 0.0));
    }

    float down = y - (r.w - bottom);
    if (bottom > 0.0 && down > 0.0) {
        return bottom - sqrt(max(bottom * bottom - down * down, 0.0));
    }

    return 0.0;
}

// A rounded rectangle's coverage blurred: across each line exactly, down
// the lines by sampling.
float blurred(vec2 p, vec4 r, vec4 radii, float sigma) {
    if (sigma <= 0.0) {
        return cover(p, r, radii);
    }

    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    float unit = 0.70710678 / sigma;
    if (radii == vec4(0.0)) {
        vec2 across = below((vec2(r.z, r.x) - p.x) * unit);
        vec2 down = below((vec2(r.w, r.y) - p.y) * unit);
        return (across.x - across.y) * (down.x - down.y);
    }

    const int steps = 16;
    float low = max(p.y - 3.0 * sigma, r.y);
    float high = min(p.y + 3.0 * sigma, r.w);
    if (high <= low) {
        return 0.0;
    }

    float tall = (high - low) / float(steps);
    float sum = 0.0;
    float before = below(vec2((low - p.y) * unit, 0.0)).x;
    for (int i = 0; i < steps; i++) {
        float y = low + (float(i) + 0.5) * tall;
        float after = below(vec2((low + float(i + 1) * tall - p.y) * unit, 0.0)).x;
        float left = r.x + inset(y, r, radii.x, radii.w);
        float right = r.z - inset(y, r, radii.y, radii.z);
        vec2 across = below((vec2(right, left) - p.x) * unit);
        sum += max(across.x - across.y, 0.0) * (after - before);
        before = after;
    }

    return sum;
}

// The image's texel at a pixel, and nothing outside the image.
vec4 fetched(vec2 at) {
    ivec2 size = textureSize(image, 0);
    ivec2 p = ivec2(floor(at));
    if (p.x < 0 || p.y < 0 || p.x >= size.x || p.y >= size.y) {
        return vec4(0.0);
    }

    return texelFetch(image, p, 0);
}

// The image at a pixel of the rectangle, its edge pixels taken again past
// it, as the software back end's blur reads.
vec4 edged(vec2 p, vec4 r, vec2 offset) {
    return fetched(clamp(p, r.xy, r.zw - 1.0) + offset);
}

// One step of the blur: the weights exp(-d²/2σ²), each worked from the one
// before, over the total.
vec4 blur(vec2 p, vec4 r, vec2 offset, float sigma, bool down, int reach, float total) {
    vec2 along = down ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
    float a = exp(-0.5 / (sigma * sigma));
    float weight = 1.0;
    float ratio = a;
    vec4 sum = edged(p, r, offset);
    for (int d = 1; d <= reach; d++) {
        weight *= ratio;
        ratio *= a * a;
        sum += weight * (edged(p - along * float(d), r, offset) + edged(p + along * float(d), r, offset));
    }

    return sum / total;
}

// A colour matrix on a premultiplied colour, as the software back end puts
// a filter's colour function: on the straight colour, clamped, and
// premultiplied again.
vec4 matrixed(vec4 c, vec4 red, vec4 green, vec4 blue, vec4 alpha, vec4 offsets) {
    if (c.a <= 0.0 && offsets.a <= 0.0) {
        return vec4(0.0);
    }

    vec4 straight = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
    vec4 made = clamp(vec4(dot(red, straight), dot(green, straight), dot(blue, straight), dot(alpha, straight)) + offsets, 0.0, 1.0);
    return vec4(made.rgb * made.a, made.a);
}

vec3 linear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void main() {
    float inside = area(pixel, clip) * cover(pixel, round_clip, round_radii);
    int kind = int(params.x + 0.5);
    vec4 made = colour;
    if (kind == 0) {
        made *= max(cover(pixel, outer, outer_radii) - cover(pixel, inner, inner_radii), 0.0);
    } else if (kind == 1) {
        made *= texelFetch(atlas, ivec2(floor(pixel + inner.xy)), 0).r;
    } else if (kind == 2) {
        vec2 size = vec2(textureSize(image, 0));
        vec2 at = (pixel - outer.xy) * inner.xy + inner.zw;
        vec4 texel = params.y > 0.5
            ? textureLod(sampler2D(image, smooth_sampler), at / size, 0.0)
            : texelFetch(image, ivec2(clamp(floor(at), vec2(0.0), size - 1.0)), 0);
        made *= texel * cover(pixel, outer, outer_radii);
    } else if (kind == 3) {
        made *= texelFetch(image, ivec2(floor(pixel + inner.xy)), 0);
        if (params.y > 0.5) {
            made.rgb = linear(made.rgb);
        }

        if (params.z > 0.5) {
            made *= texelFetch(atlas, ivec2(floor(pixel + inner.zw)), 0).r;
        }
    } else if (kind == 5) {
        made = blur(floor(pixel), outer, inner.xy, params.y, params.z > 0.5, int(params.w + 0.5), inner.z);
    } else if (kind == 6) {
        made = matrixed(fetched(pixel + params.yz), outer, outer_radii, inner, inner_radii, colour);
    } else {
        float shade = blurred(pixel, outer, outer_radii, params.y);
        float box = cover(pixel, inner, inner_radii);
        if (params.z > 0.5) {
            shade = (1.0 - shade) * box;
        } else if (params.w > 0.5) {
            shade *= 1.0 - box;
        }

        made *= shade;
    }

    target = made * inside;
}
