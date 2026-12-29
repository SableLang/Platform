#version 450
#extension GL_EXT_samplerless_texture_functions : require

// A quad's pixels. Colors are premultiplied and sRGB-encoded, as the
// software canvas composes them. Rectangles are (left, top, right, bottom),
// radii (top left, top right, bottom right, bottom left), all in the
// window's pixels.
//
// params.x says what is drawn:
//   0  outer less inner, filled: a box, or the ring between two
//   1  coverage from the atlas, at the pixel plus inner.xy
//   2  an image in outer, its texel at (pixel - outer.xy) * inner.xy +
//      inner.zw; params.y is 1 for bilinear, 2 for bicubic and 0 for the
//      nearest. Where inner_radii.z is not 0, nothing of the image is read
//      but from inner_radii.xy to inner_radii.zw, its edge texels taken
//      again past them
//   3  a picture drawn elsewhere, texel for pixel, at the pixel plus
//      inner.xy; params.y is 1 to give linear color, for a target that
//      encodes what it is given, and params.z 1 to cover it with the atlas
//      at the pixel plus inner.zw; params.w is 1 to cover it with the alpha
//      of the second image, at the pixel plus inner_radii.xy, and 2 with its
//      luminance
//   4  a shadow: outer is the shape it is cast by, params.y the blur's
//      sigma across and params.w down, inner the box; params.z is 1 for an
//      inset one and 2 for one left out of the box
//   5  a step of a Gaussian blur, across for params.z 0 and down for 1:
//      params.y is its sigma, params.w how far its kernel reaches and
//      inner.z what its weights add up to; the image is read at the pixel
//      plus inner.xy, and nothing past outer but its edge pixels again
//   6  a color matrix on the image's straight color at the pixel plus
//      params.yz, its rows outer, outer_radii, inner and inner_radii and its
//      offsets color, each channel clamped
//   7  a gradient, its colors the image's first row (its ramp) read at
//      its parameter, the second row saying where it gives way at once.
//      The pixel in the gradient's own space is q = (inner.x x + inner.z y
//      + inner_radii.x, inner.y x + inner.w y + inner_radii.y). params.y
//      is the kind, plus 8 times the spread (0 pad, 1 repeat, 2 reflect),
//      plus 32 where it is covered by the atlas at the pixel plus outer.xy
//      and not by outer (with outer_radii): 1 linear, its parameter q.x;
//      2, 3 and 4 radial, the focus at the origin, the circles' radii
//      growing by 1, -1 and 0 from the focal one's, params.w,
//      inner_radii.zw the center less the focus and params.z the
//      quadratic's a; 5 conic, from the angle inner_radii.z over a sweep
//      of inner_radii.w
//   8  a layer put on what is under it by a blend mode, params.y
//      (GpuEncoder.number): the layer the image at the pixel plus inner.xy,
//      times color, what is under it the second image at the pixel plus
//      inner_radii.xy, covered with the atlas as 3 is. What it gives takes
//      the place of what is there; but where params.w is 1, it is what gives
//      the same put over what is there, for a picture that has not all of
//      what is under it
//   9  a texture of the caller's in outer, as 2 is an image, of the size
//      outer_radii.xy whatever the texture's own is; params.y is 3 for
//      bicubic but the nearest where the two sizes are one. params.z is 1
//      where its texels' colors are not multiplied by their alpha, and
//      params.w 1 where they are in linear light
//
// Where lean.y is 1, outer, inner and an image's texel are not in the window's
// pixels but in the quad's own, turned about a point of the window, turn.zw:
// across goes along turn.xy and down square to it, and what is a pixel further
// down is lean.x further across (GpuTurn).

layout(location = 0) in vec2 pixel;
layout(location = 1) flat in vec4 color;
layout(location = 2) flat in vec4 params;
layout(location = 3) flat in vec4 outer;
layout(location = 4) flat in vec4 outer_radii;
layout(location = 5) flat in vec4 inner;
layout(location = 6) flat in vec4 inner_radii;
layout(location = 7) flat in vec4 clip;
layout(location = 8) flat in vec4 round_clip;
layout(location = 9) flat in vec4 round_radii;
layout(location = 10) flat in vec4 turn;
layout(location = 11) flat in vec2 lean;

layout(set = 0, binding = 0) uniform texture2D atlas;
layout(set = 0, binding = 1) uniform texture2D image;
layout(set = 0, binding = 2) uniform sampler smooth_sampler;
layout(set = 1, binding = 0) uniform texture2D second;

layout(location = 0) out vec4 target;

// How much of the pixel round p is inside the rectangle.
float area(vec2 p, vec4 r) {
    vec2 d = max(min(p + 0.5, r.zw) - max(p - 0.5, r.xy), vec2(0.0));
    return d.x * d.y;
}

// How much of a pixel a corner of a radius of up to a pixel leaves out: what
// of the corner's square is in the pixel and not in the circle, summed over
// eight strips across, each exact down its middle. The edge of so small a
// circle is not straight across a pixel, as `corner` takes it.
float small_corner(vec2 p, vec2 center, vec2 out_, float radius) {
    if (radius <= 0.0 || radius > 1.0) {
        return 0.0;
    }

    vec2 d = (p - center) * out_;
    vec2 from = clamp(d - 0.5, 0.0, radius);
    vec2 to = clamp(d + 0.5, 0.0, radius);
    float wide = (to.x - from.x) / 8.0;
    if (wide <= 0.0 || to.y <= from.y) {
        return 0.0;
    }

    float missing = 0.0;
    for (int i = 0; i < 8; i++) {
        float x = from.x + (float(i) + 0.5) * wide;
        missing += to.y - clamp(sqrt(max(radius * radius - x * x, 0.0)), from.y, to.y);
    }

    return missing * wide;
}

// The coverage of a rounded corner whose circle is of this radius and
// center, for a pixel in the corner's square; out points to the corner.
float corner(float covered, vec2 p, vec2 center, vec2 out_, float radius) {
    vec2 d = (p - center) * out_;
    if (radius > 1.0 && d.x > 0.0 && d.y > 0.0) {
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
    c -= small_corner(p, r.xy + radii.x, vec2(-1.0, -1.0), radii.x)
        + small_corner(p, vec2(r.z - radii.y, r.y + radii.y), vec2(1.0, -1.0), radii.y)
        + small_corner(p, r.zw - radii.z, vec2(1.0, 1.0), radii.z)
        + small_corner(p, vec2(r.x + radii.w, r.w - radii.w), vec2(-1.0, 1.0), radii.w);
    return max(c, 0.0);
}

// How much of a pixel is on the inner side of an edge its center is this far
// inside of, n how far the edge's normal goes across and down: exact, as the
// software canvas's area is.
float side(float d, vec2 n) {
    float a = max(n.x, n.y);
    float b = min(n.x, n.y);
    float far = (a + b) * 0.5;
    if (abs(d) >= far) {
        return d > 0.0 ? 1.0 : 0.0;
    }

    if (abs(d) <= (a - b) * 0.5) {
        return 0.5 + d / a;
    }

    float past = far - abs(d);
    float part = past * past / (2.0 * a * b);
    return d > 0.0 ? 1.0 - part : part;
}

// A corner's coverage, as `corner` gives it, where the shape leans: the
// distance to the circle over how fast it changes from pixel to pixel.
float leaning_corner(float covered, vec2 p, vec2 center, vec2 out_, float radius, float k) {
    vec2 d = (p - center) * out_;
    if (radius > 0.0 && d.x > 0.0 && d.y > 0.0) {
        float far = length(d);
        vec2 g = d / far * out_;
        return min(covered, clamp((radius - far) / length(vec2(g.x, g.y - k * g.x)) + 0.5, 0.0, 1.0));
    }

    return covered;
}

// The coverage of a rounded rectangle in a turned quad's own pixels.
float leaning_cover(vec2 p, vec4 r, vec4 radii, vec4 turn, float k) {
    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    float s = 1.0 / sqrt(1.0 + k * k);
    vec2 across = abs(vec2(turn.x + k * turn.y, turn.y - k * turn.x)) * s;
    vec2 down = abs(turn.yx);
    float c = max(side((p.x - r.x) * s, across) + side((r.z - p.x) * s, across) - 1.0, 0.0)
        * max(side(p.y - r.y, down) + side(r.w - p.y, down) - 1.0, 0.0);
    if (c <= 0.0) {
        return 0.0;
    }

    c = leaning_corner(c, p, r.xy + radii.x, vec2(-1.0, -1.0), radii.x, k);
    c = leaning_corner(c, p, vec2(r.z - radii.y, r.y + radii.y), vec2(1.0, -1.0), radii.y, k);
    c = leaning_corner(c, p, r.zw - radii.z, vec2(1.0, 1.0), radii.z, k);
    c = leaning_corner(c, p, vec2(r.x + radii.w, r.w - radii.w), vec2(-1.0, 1.0), radii.w, k);
    return c;
}

// The place of a pixel of the window in a turned quad's own.
vec2 turned(vec2 p, vec4 turn, float k) {
    vec2 d = p - turn.zw;
    float down = dot(d, vec2(-turn.y, turn.x));
    return vec2(dot(d, turn.xy) - k * down, down);
}

// The coverage of a rounded rectangle of the quad's, level or turned.
float covered(vec2 p, vec4 r, vec4 radii) {
    return lean.y > 0.5 ? leaning_cover(p, r, radii, turn, lean.x) : cover(p, r, radii);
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
// the lines by sampling. Its sigma is given across and down, in the shape's
// own space: one that leans is blurred before it leans, as the software back
// end blurs it.
float blurred(vec2 p, vec4 r, vec4 radii, vec2 sigma) {
    if (min(sigma.x, sigma.y) <= 0.0) {
        return covered(p, r, radii);
    }

    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    vec2 unit = 0.70710678 / sigma;
    if (radii == vec4(0.0)) {
        vec2 across = below((vec2(r.z, r.x) - p.x) * unit.x);
        vec2 down = below((vec2(r.w, r.y) - p.y) * unit.y);
        return (across.x - across.y) * (down.x - down.y);
    }

    const int steps = 16;
    float low = max(p.y - 3.0 * sigma.y, r.y);
    float high = min(p.y + 3.0 * sigma.y, r.w);
    if (high <= low) {
        return 0.0;
    }

    float tall = (high - low) / float(steps);
    float sum = 0.0;
    float before = below(vec2((low - p.y) * unit.y, 0.0)).x;
    for (int i = 0; i < steps; i++) {
        float y = low + (float(i) + 0.5) * tall;
        float after = below(vec2((low + float(i + 1) * tall - p.y) * unit.y, 0.0)).x;
        float left = r.x + inset(y, r, radii.x, radii.w);
        float right = r.z - inset(y, r, radii.y, radii.z);
        vec2 across = below((vec2(right, left) - p.x) * unit.x);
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

// A color matrix on a premultiplied color, as the software back end puts
// a filter's color function: on the straight color, clamped, and
// premultiplied again.
vec4 matrixed(vec4 c, vec4 red, vec4 green, vec4 blue, vec4 alpha, vec4 offsets) {
    if (c.a <= 0.0 && offsets.a <= 0.0) {
        return vec4(0.0);
    }

    vec4 straight = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
    vec4 made = clamp(vec4(dot(red, straight), dot(green, straight), dot(blue, straight), dot(alpha, straight)) + offsets, 0.0, 1.0);
    return vec4(made.rgb * made.a, made.a);
}

// The Mitchell–Netravali cubic (B = C = 1/3) weights of the four texels
// about a point t of the way from the second to the third.
vec4 mitchell(float t) {
    vec4 x = vec4(1.0 + t, t, 1.0 - t, 2.0 - t);
    vec4 inner_ = ((7.0 * x - 12.0) * x * x + 16.0 / 3.0) / 6.0;
    vec4 outer_ = (((-7.0 / 3.0) * x + 12.0) * x * x - 20.0 * x + 32.0 / 3.0) / 6.0;
    return vec4(outer_.x, inner_.y, inner_.z, outer_.w);
}

// The image at a place, from the sixteen texels about it, the edge texels of
// the part read taken again past it: each channel clamped to 0 and the alpha, as the
// software back end samples.
vec4 bicubic(vec2 at, vec4 part) {
    vec2 u = at - 0.5;
    vec2 first = floor(u);
    vec4 wx = mitchell(u.x - first.x);
    vec4 wy = mitchell(u.y - first.y);
    vec4 sum = vec4(0.0);
    for (int j = 0; j < 4; j++) {
        for (int i = 0; i < 4; i++) {
            ivec2 p = clamp(ivec2(first) + ivec2(i - 1, j - 1), ivec2(part.xy), ivec2(part.zw) - 1);
            sum += wx[i] * wy[j] * texelFetch(image, p, 0);
        }
    }

    float a = clamp(sum.a, 0.0, 1.0);
    return vec4(clamp(sum.rgb, vec3(0.0), vec3(a)), a);
}

// A gradient's parameter at a point of its own space, as the software back
// end works it out; y is 0 where no circle of a radial one passes.
vec2 parameter(vec2 q, int kind) {
    if (kind == 1) {
        return vec2(q.x, 1.0);
    }

    if (kind == 5) {
        float turn = 6.28318530718;
        float angle = atan(q.y, q.x) - inner_radii.z;
        angle -= floor(angle / turn) * turn;
        return vec2(angle / inner_radii.w, 1.0);
    }

    // |q - t·cd| = r0 + t·dr: a·t² - 2b·t + c = 0.
    float dr = kind == 2 ? 1.0 : (kind == 3 ? -1.0 : 0.0);
    float r0 = params.w;
    float a = params.z;
    float b = dot(q, inner_radii.zw) + r0 * dr;
    float c = dot(q, q) - r0 * r0;
    if (a == 0.0) {
        if (b == 0.0) {
            return vec2(0.0);
        }

        float t = c / (2.0 * b);
        return vec2(t, r0 + t * dr >= 0.0 ? 1.0 : 0.0);
    }

    float d = b * b - a * c;
    if (d < 0.0) {
        return vec2(0.0);
    }

    float root = sqrt(d);
    float t1 = (b + root) / a;
    float t2 = (b - root) / a;
    float high = max(t1, t2);
    float low = min(t1, t2);
    if (r0 + high * dr >= 0.0) {
        return vec2(high, 1.0);
    }

    return vec2(low, r0 + low * dr >= 0.0 ? 1.0 : 0.0);
}

// A gradient's color at the pixel, premultiplied, from its ramp.
vec4 gradient(vec2 p, int kind, int spread) {
    vec2 q = vec2(inner.x * p.x + inner.z * p.y + inner_radii.x, inner.y * p.x + inner.w * p.y + inner_radii.y);
    vec2 found = parameter(q, kind);
    if (found.y < 0.5) {
        return vec4(0.0);
    }

    float t = found.x;
    float s = clamp(t, 0.0, 1.0);
    if (spread == 1) {
        s = t - floor(t);
    } else if (spread == 2) {
        float m = t - floor(t * 0.5) * 2.0;
        s = m > 1.0 ? 2.0 - m : m;
    }

    // Between two places, and at once from one to the other where the
    // second row says so.
    int wide = textureSize(image, 0).x;
    float at = s * float(wide - 1);
    int place = int(floor(at));
    vec4 hard = texelFetch(image, ivec2(place, 1), 0);
    if (hard.r > 0.5) {
        return texelFetch(image, ivec2(at - float(place) < hard.g ? place : min(place + 1, wide - 1), 0), 0);
    }

    return textureLod(sampler2D(image, smooth_sampler), vec2((at + 0.5) / float(wide), 0.25), 0.0);
}

// A color rounded to eight bits a channel, as the software canvas keeps it.
vec4 eighth(vec4 c) {
    return floor(c * 255.0 + 0.5) / 255.0;
}

float hard_light(float s, float b) {
    return s <= 0.5 ? b * 2.0 * s : b + (2.0 * s - 1.0) - b * (2.0 * s - 1.0);
}

// A channel of a separable blend mode, what is under it b and the source s,
// both straight (Sable.Drawing's blendChannel).
float blended_channel(int mode, float b, float s) {
    if (mode == 13) {
        return b * s;
    } else if (mode == 14) {
        return b + s - b * s;
    } else if (mode == 15) {
        return hard_light(b, s);
    } else if (mode == 16) {
        return min(b, s);
    } else if (mode == 17) {
        return max(b, s);
    } else if (mode == 18) {
        return b <= 0.0 ? 0.0 : (s >= 1.0 ? 1.0 : min(b / (1.0 - s), 1.0));
    } else if (mode == 19) {
        return b >= 1.0 ? 1.0 : (s <= 0.0 ? 0.0 : 1.0 - min((1.0 - b) / s, 1.0));
    } else if (mode == 20) {
        return hard_light(s, b);
    } else if (mode == 21) {
        if (s <= 0.5) {
            return b - (1.0 - 2.0 * s) * b * (1.0 - b);
        }

        float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
        return b + (2.0 * s - 1.0) * (d - b);
    } else if (mode == 22) {
        return abs(b - s);
    }

    return b + s - 2.0 * b * s;
}

float luminosity(vec3 c) {
    return dot(c, vec3(0.3, 0.59, 0.11));
}

float saturation(vec3 c) {
    return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

// The color with this luminosity, brought back within 0 to 1.
vec3 with_luminosity(vec3 c, float l) {
    vec3 moved = c + (l - luminosity(c));
    float lum = luminosity(moved);
    float low = min(min(moved.r, moved.g), moved.b);
    float high = max(max(moved.r, moved.g), moved.b);
    float k = 1.0;
    if (low < 0.0 && lum - low != 0.0) {
        k = lum / (lum - low);
    }

    if (high > 1.0 && high - lum != 0.0) {
        k *= (1.0 - lum) / (high - lum);
    }

    return max(lum + (moved - lum) * k, vec3(0.0));
}

vec3 with_saturation(vec3 c, float s) {
    float low = min(min(c.r, c.g), c.b);
    float high = max(max(c.r, c.g), c.b);
    return high > low ? (c - low) * (s / (high - low)) : vec3(0.0);
}

// The source on what is under it by a mode, both premultiplied, as the
// software canvas composites them (Sable.Drawing's composite).
vec4 composite(vec4 s, vec4 d, int mode) {
    if (mode < 13) {
        // Porter and Duff's operators: how much of each is kept.
        vec2 f = vec2(1.0, 1.0 - s.a);
        if (mode == 0) {
            f = vec2(0.0, 0.0);
        } else if (mode == 1) {
            f = vec2(1.0, 0.0);
        } else if (mode == 2) {
            f = vec2(0.0, 1.0);
        } else if (mode == 4) {
            f = vec2(1.0 - d.a, 1.0);
        } else if (mode == 5) {
            f = vec2(d.a, 0.0);
        } else if (mode == 6) {
            f = vec2(0.0, s.a);
        } else if (mode == 7) {
            f = vec2(1.0 - d.a, 0.0);
        } else if (mode == 8) {
            f = vec2(0.0, 1.0 - s.a);
        } else if (mode == 9) {
            f = vec2(d.a, 1.0 - s.a);
        } else if (mode == 10) {
            f = vec2(1.0 - d.a, s.a);
        } else if (mode == 11) {
            f = vec2(1.0 - d.a, 1.0 - s.a);
        } else if (mode == 12) {
            f = vec2(1.0, 1.0);
        }

        return min(s * f.x + d * f.y, vec4(1.0));
    }

    vec3 made = s.rgb * (1.0 - d.a) + d.rgb * (1.0 - s.a);
    float both = s.a * d.a;
    if (both > 0.0) {
        vec3 cs = s.rgb / s.a;
        vec3 cb = d.rgb / d.a;
        vec3 b;
        if (mode == 24) {
            b = with_luminosity(with_saturation(cs, saturation(cb)), luminosity(cb));
        } else if (mode == 25) {
            b = with_luminosity(with_saturation(cb, saturation(cs)), luminosity(cb));
        } else if (mode == 26) {
            b = with_luminosity(cs, luminosity(cb));
        } else if (mode == 27) {
            b = with_luminosity(cb, luminosity(cs));
        } else {
            b = vec3(blended_channel(mode, cb.r, cs.r), blended_channel(mode, cb.g, cs.g), blended_channel(mode, cb.b, cs.b));
        }

        made += both * b;
    }

    return min(vec4(made, s.a + d.a * (1.0 - s.a)), vec4(1.0));
}

// What put over what is under it gives the two composited, which may be drawn
// elsewhere. Its alpha is the source's, or as much more as the light added
// takes: a color is no more than its alpha.
vec4 mixed(vec4 s, vec4 d, int mode) {
    vec3 made = composite(s, d, mode).rgb;
    vec3 lighter = clamp((made - d.rgb) / max(vec3(1.0) - d.rgb, vec3(0.0001)), vec3(0.0), vec3(1.0));
    float a = max(s.a, max(max(lighter.r, lighter.g), lighter.b));
    return vec4(clamp(made - d.rgb * (1.0 - a), vec3(0.0), vec3(a)), a);
}

vec3 linear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 encoded(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

// A texel of a texture of the caller's as the interface has colors.
vec4 taken(ivec2 p) {
    vec4 c = clamp(texelFetch(image, p, 0), 0.0, 1.0);
    bool straight = params.z > 0.5;
    if (params.w > 0.5) {
        c.rgb = encoded(straight ? c.rgb : (c.a > 0.0 ? min(c.rgb / c.a, vec3(1.0)) : vec3(0.0)));
        straight = true;
    }

    return straight ? vec4(c.rgb * c.a, c.a) : c;
}

// A texture of the caller's at a place of it, as `bicubic` reads an image:
// each texel is made the interface's before it is mixed with others, which a
// sampler has no way to.
vec4 mixture(vec2 at, vec4 part) {
    vec2 size = vec2(textureSize(image, 0));
    int how = int(params.y + 0.5);
    if (how == 3) {
        how = size == outer_radii.xy ? 0 : 2;
    }

    if (how == 0) {
        return taken(ivec2(clamp(floor(at), part.xy, part.zw - 1.0)));
    }

    vec2 first = floor(at - 0.5);
    vec2 t = at - 0.5 - first;
    vec4 wx = how == 1 ? vec4(0.0, 1.0 - t.x, t.x, 0.0) : mitchell(t.x);
    vec4 wy = how == 1 ? vec4(0.0, 1.0 - t.y, t.y, 0.0) : mitchell(t.y);
    int from = how == 1 ? 1 : 0;
    vec4 sum = vec4(0.0);
    for (int j = from; j < 4 - from; j++) {
        for (int i = from; i < 4 - from; i++) {
            sum += wx[i] * wy[j] * taken(clamp(ivec2(first) + ivec2(i - 1, j - 1), ivec2(part.xy), ivec2(part.zw) - 1));
        }
    }

    float a = clamp(sum.a, 0.0, 1.0);
    return vec4(clamp(sum.rgb, vec3(0.0), vec3(a)), a);
}

void main() {
    float inside = area(pixel, clip) * cover(pixel, round_clip, round_radii);
    int kind = int(params.x + 0.5);
    vec4 made = color;
    vec2 p = lean.y > 0.5 ? turned(pixel, turn, lean.x) : pixel;
    if (kind == 8) {
        float c = inside;
        if (params.z > 0.5) {
            c *= texelFetch(atlas, ivec2(floor(pixel + inner.zw)), 0).r;
        }

        vec4 under = texelFetch(second, ivec2(floor(pixel + inner_radii.xy)), 0);
        vec4 over = eighth(texelFetch(image, ivec2(floor(pixel + inner.xy)), 0) * color);
        int mode = int(params.y + 0.5);
        target = params.w > 0.5 ? mixed(over, under, mode) * c : mix(under, composite(over, under, mode), c);
        return;
    }

    if (kind == 0) {
        made *= max(covered(p, outer, outer_radii) - covered(p, inner, inner_radii), 0.0);
    } else if (kind == 1) {
        made *= texelFetch(atlas, ivec2(floor(pixel + inner.xy)), 0).r;
    } else if (kind == 2) {
        vec2 size = vec2(textureSize(image, 0));
        vec4 part = inner_radii.z > 0.0 ? inner_radii : vec4(0.0, 0.0, size);
        vec2 at = (p - outer.xy) * inner.xy + inner.zw;
        vec4 texel = params.y > 1.5
            ? bicubic(at, part)
            : params.y > 0.5
            ? textureLod(sampler2D(image, smooth_sampler), (inner_radii.z > 0.0 ? clamp(at, part.xy + 0.5, part.zw - 0.5) : at) / size, 0.0)
            : texelFetch(image, ivec2(clamp(floor(at), part.xy, part.zw - 1.0)), 0);
        made *= texel * covered(p, outer, outer_radii);
    } else if (kind == 3) {
        made *= texelFetch(image, ivec2(floor(pixel + inner.xy)), 0);
        if (params.y > 0.5) {
            made.rgb = linear(made.rgb);
        }

        if (params.z > 0.5) {
            made *= texelFetch(atlas, ivec2(floor(pixel + inner.zw)), 0).r;
        }

        if (params.w > 0.5) {
            vec4 mask = texelFetch(second, ivec2(floor(pixel + inner_radii.xy)), 0);
            made *= params.w > 1.5 ? floor(dot(mask.rgb, vec3(0.2125, 0.7154, 0.0721)) * 255.0 + 0.5) / 255.0 : mask.a;
        }
    } else if (kind == 5) {
        made = blur(floor(pixel), outer, inner.xy, params.y, params.z > 0.5, int(params.w + 0.5), inner.z);
    } else if (kind == 6) {
        made = matrixed(fetched(pixel + params.yz), outer, outer_radii, inner, inner_radii, color);
    } else if (kind == 7) {
        int how = int(params.y + 0.5);
        made *= gradient(pixel, how & 7, (how >> 3) & 3);
        made *= (how & 32) != 0
            ? texelFetch(atlas, ivec2(floor(pixel + outer.xy)), 0).r
            : covered(p, outer, outer_radii);
    } else if (kind == 9) {
        vec2 grown = vec2(textureSize(image, 0)) / outer_radii.xy;
        vec4 part = vec4(floor(inner_radii.xy * grown), ceil(inner_radii.zw * grown));
        made *= mixture(((p - outer.xy) * inner.xy + inner.zw) * grown, part) * covered(p, outer, vec4(0.0));
    } else {
        float shade = blurred(p, outer, outer_radii, params.yw);
        float box = covered(p, inner, inner_radii);
        if (params.z > 0.5 && params.z < 1.5) {
            shade = (1.0 - shade) * box;
        } else if (params.z > 1.5) {
            shade *= 1.0 - box;
        }

        made *= shade;
    }

    target = made * inside;
}
