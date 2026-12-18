// ui.vert and ui.frag in the Metal Shading Language, to graphics-metal's
// binding layout (Platform.Graphics.Metal.MetalBindings): set 0 is
// [[buffer(0)]] with each binding at its [[id]], push constants are
// [[buffer(8)]], and attributes are by location. The same arithmetic, so a
// change to either of those is a change here: GpuBackEndTests holds each to
// the software back end's pictures.

#include <metal_stdlib>

using namespace metal;

// One rectangle of pixels per instance, in the pixels of the window; the
// pass says which of them it covers. GpuQuad.sb writes the instance, in this
// order.
struct Quad {
    float4 quad [[attribute(0)]];
    float4 colour [[attribute(1)]];
    float4 params [[attribute(2)]];
    float4 outer [[attribute(3)]];
    float4 outer_radii [[attribute(4)]];
    float4 inner [[attribute(5)]];
    float4 inner_radii [[attribute(6)]];
    float4 clip [[attribute(7)]];
    float4 round_clip [[attribute(8)]];
    float4 round_radii [[attribute(9)]];
};

struct Push {
    float2 origin;
    float2 size;
};

struct Covered {
    float4 position [[position]];
    float2 pixel;
    float4 colour [[flat]];
    float4 params [[flat]];
    float4 outer [[flat]];
    float4 outer_radii [[flat]];
    float4 inner [[flat]];
    float4 inner_radii [[flat]];
    float4 clip [[flat]];
    float4 round_clip [[flat]];
    float4 round_radii [[flat]];
};

struct Images {
    texture2d<float> atlas [[id(0)]];
    texture2d<float> image [[id(1)]];
    sampler smooth_sampler [[id(2)]];
};

vertex Covered ui_vertex(Quad in [[stage_in]], constant Push& push [[buffer(8)]], uint id [[vertex_id]]) {
    // Two triangles: corners 0 1 2, 2 1 3.
    uint at = id < 3 ? id : (id == 3 ? 2 : (id == 4 ? 1 : 3));
    float2 corner = float2(float(at & 1), float(at >> 1));
    Covered out;
    out.pixel = mix(in.quad.xy, in.quad.zw, corner);
    out.colour = in.colour;
    out.params = in.params;
    out.outer = in.outer;
    out.outer_radii = in.outer_radii;
    out.inner = in.inner;
    out.inner_radii = in.inner_radii;
    out.clip = in.clip;
    out.round_clip = in.round_clip;
    out.round_radii = in.round_radii;
    float2 place = (out.pixel - push.origin) / push.size;
    // Every backend puts the top of the picture at the top of clip space.
    out.position = float4(place.x * 2.0 - 1.0, 1.0 - place.y * 2.0, 0.0, 1.0);
    return out;
}

// How much of the pixel round p is inside the rectangle.
static float area(float2 p, float4 r) {
    float2 d = max(min(p + 0.5, r.zw) - max(p - 0.5, r.xy), float2(0.0));
    return d.x * d.y;
}

// The coverage of a rounded corner whose circle is of this radius and
// centre, for a pixel in the corner's square; out points to the corner.
static float corner(float covered, float2 p, float2 centre, float2 out_, float radius) {
    float2 d = (p - centre) * out_;
    if (radius > 0.0 && d.x > 0.0 && d.y > 0.0) {
        return min(covered, clamp(radius - length(d) + 0.5, 0.0, 1.0));
    }

    return covered;
}

static float cover(float2 p, float4 r, float4 radii) {
    float c = area(p, r);
    if (c <= 0.0) {
        return 0.0;
    }

    c = corner(c, p, r.xy + radii.x, float2(-1.0, -1.0), radii.x);
    c = corner(c, p, float2(r.z - radii.y, r.y + radii.y), float2(1.0, -1.0), radii.y);
    c = corner(c, p, r.zw - radii.z, float2(1.0, 1.0), radii.z);
    c = corner(c, p, float2(r.x + radii.w, r.w - radii.w), float2(-1.0, 1.0), radii.w);
    return c;
}

// The integral of a Gaussian of sigma 1/sqrt(2) up to x, from 0 to 1.
static float2 below(float2 x) {
    float2 s = sign(x);
    float2 a = abs(x);
    float2 t = 1.0 + (0.278393 + (0.230389 + (0.000972 + 0.078108 * a) * a) * a) * a;
    t *= t;
    return 0.5 + 0.5 * (s - s / (t * t));
}

// How far in a side is at a height, for its two corners.
static float inset(float y, float4 r, float top, float bottom) {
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
static float blurred(float2 p, float4 r, float4 radii, float sigma) {
    if (sigma <= 0.0) {
        return cover(p, r, radii);
    }

    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    float unit = 0.70710678 / sigma;
    if (all(radii == float4(0.0))) {
        float2 across = below((float2(r.z, r.x) - p.x) * unit);
        float2 down = below((float2(r.w, r.y) - p.y) * unit);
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
    float before = below(float2((low - p.y) * unit, 0.0)).x;
    for (int i = 0; i < steps; i++) {
        float y = low + (float(i) + 0.5) * tall;
        float after = below(float2((low + float(i + 1) * tall - p.y) * unit, 0.0)).x;
        float left = r.x + inset(y, r, radii.x, radii.w);
        float right = r.z - inset(y, r, radii.y, radii.z);
        float2 across = below((float2(right, left) - p.x) * unit);
        sum += max(across.x - across.y, 0.0) * (after - before);
        before = after;
    }

    return sum;
}

static float3 linear(float3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, float3(2.4)), step(float3(0.04045), c));
}

// The texel at a place, and nothing outside the texture, where Vulkan's fetch
// is nothing too and Metal's read is not defined.
static float4 texel(texture2d<float> from, float2 at) {
    if (any(at < 0.0) || at.x >= float(from.get_width()) || at.y >= float(from.get_height())) {
        return float4(0.0);
    }

    return from.read(uint2(at));
}

// The image at a pixel of the rectangle, its edge pixels taken again past
// it, as the software back end's blur reads.
static float4 edged(texture2d<float> from, float2 p, float4 r, float2 offset) {
    return texel(from, floor(clamp(p, r.xy, r.zw - 1.0) + offset));
}

// One step of the blur: the weights exp(-d²/2σ²), each worked from the one
// before, over the total.
static float4 blur(texture2d<float> from, float2 p, float4 r, float2 offset, float sigma, bool down, int reach, float total) {
    float2 along = down ? float2(0.0, 1.0) : float2(1.0, 0.0);
    float a = exp(-0.5 / (sigma * sigma));
    float weight = 1.0;
    float ratio = a;
    float4 sum = edged(from, p, r, offset);
    for (int d = 1; d <= reach; d++) {
        weight *= ratio;
        ratio *= a * a;
        sum += weight * (edged(from, p - along * float(d), r, offset) + edged(from, p + along * float(d), r, offset));
    }

    return sum / total;
}

// A colour matrix on a premultiplied colour, as the software back end puts
// a filter's colour function: on the straight colour, clamped, and
// premultiplied again.
static float4 matrixed(float4 c, float4 red, float4 green, float4 blue, float4 alpha, float4 offsets) {
    if (c.a <= 0.0 && offsets.a <= 0.0) {
        return float4(0.0);
    }

    float4 straight = float4(c.a > 0.0 ? c.rgb / c.a : float3(0.0), c.a);
    float4 made = clamp(float4(dot(red, straight), dot(green, straight), dot(blue, straight), dot(alpha, straight)) + offsets, 0.0, 1.0);
    return float4(made.rgb * made.a, made.a);
}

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

fragment float4 ui_fragment(Covered in [[stage_in]], constant Images& images [[buffer(0)]]) {
    float2 pixel = in.pixel;
    float inside = area(pixel, in.clip) * cover(pixel, in.round_clip, in.round_radii);
    int kind = int(in.params.x + 0.5);
    float4 made = in.colour;
    if (kind == 0) {
        made *= max(cover(pixel, in.outer, in.outer_radii) - cover(pixel, in.inner, in.inner_radii), 0.0);
    } else if (kind == 1) {
        made *= texel(images.atlas, floor(pixel + in.inner.xy)).r;
    } else if (kind == 2) {
        float2 size = float2(images.image.get_width(), images.image.get_height());
        float2 at = (pixel - in.outer.xy) * in.inner.xy + in.inner.zw;
        float4 found = in.params.y > 0.5
            ? images.image.sample(images.smooth_sampler, at / size, level(0.0))
            : texel(images.image, clamp(floor(at), float2(0.0), size - 1.0));
        made *= found * cover(pixel, in.outer, in.outer_radii);
    } else if (kind == 3) {
        made *= texel(images.image, floor(pixel + in.inner.xy));
        if (in.params.y > 0.5) {
            made.rgb = linear(made.rgb);
        }

        if (in.params.z > 0.5) {
            made *= texel(images.atlas, floor(pixel + in.inner.zw)).r;
        }
    } else if (kind == 5) {
        made = blur(images.image, floor(pixel), in.outer, in.inner.xy, in.params.y, in.params.z > 0.5, int(in.params.w + 0.5), in.inner.z);
    } else if (kind == 6) {
        made = matrixed(texel(images.image, floor(pixel + in.params.yz)), in.outer, in.outer_radii, in.inner, in.inner_radii, in.colour);
    } else {
        float shade = blurred(pixel, in.outer, in.outer_radii, in.params.y);
        float box = cover(pixel, in.inner, in.inner_radii);
        if (in.params.z > 0.5) {
            shade = (1.0 - shade) * box;
        } else if (in.params.w > 0.5) {
            shade *= 1.0 - box;
        }

        made *= shade;
    }

    return made * inside;
}
