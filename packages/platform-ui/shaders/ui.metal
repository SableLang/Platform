// ui.vert and ui.frag in the Metal Shading Language, to graphics-metal's
// binding layout (Platform.Graphics.Metal.MetalBindings): set 0 is
// [[buffer(0)]] with each binding at its [[id]], push constants are
// [[buffer(8)]], and attributes are by location. The vertex function takes
// instances that are turned where TURNED is defined (UiShaders), as ui.vert
// does. The same arithmetic, so a
// change to either of those is a change here: GpuBackEndTests holds each to
// the software back end's pictures.

#include <metal_stdlib>

using namespace metal;

// One rectangle of pixels per instance, in the pixels of the window; the
// pass says which of them it covers. GpuQuad.sb writes the instance, in this
// order.
struct Quad {
    float4 quad [[attribute(0)]];
    float4 color [[attribute(1)]];
    float4 params [[attribute(2)]];
    float4 outer [[attribute(3)]];
    float4 outer_radii [[attribute(4)]];
    float4 inner [[attribute(5)]];
    float4 inner_radii [[attribute(6)]];
    float4 clip [[attribute(7)]];
    float4 round_clip [[attribute(8)]];
    float4 round_radii [[attribute(9)]];
#ifdef TURNED
    float4 turn [[attribute(10)]];
    float4 lean [[attribute(11)]];
#endif
};

struct Push {
    float2 origin;
    float2 size;
};

struct Covered {
    float4 position [[position]];
    float2 pixel;
    float4 color [[flat]];
    float4 params [[flat]];
    float4 outer [[flat]];
    float4 outer_radii [[flat]];
    float4 inner [[flat]];
    float4 inner_radii [[flat]];
    float4 clip [[flat]];
    float4 round_clip [[flat]];
    float4 round_radii [[flat]];
    float4 turn [[flat]];
    float2 lean [[flat]];
};

struct Images {
    texture2d<float> atlas [[id(0)]];
    texture2d<float> image [[id(1)]];
    sampler smooth_sampler [[id(2)]];
};

struct Second {
    texture2d<float> image [[id(0)]];
};

vertex Covered ui_vertex(Quad in [[stage_in]], constant Push& push [[buffer(8)]], uint id [[vertex_id]]) {
    // Two triangles: corners 0 1 2, 2 1 3.
    uint at = id < 3 ? id : (id == 3 ? 2 : (id == 4 ? 1 : 3));
    float2 corner = float2(float(at & 1), float(at >> 1));
    Covered out;
    out.pixel = mix(in.quad.xy, in.quad.zw, corner);
    out.color = in.color;
    out.params = in.params;
    out.outer = in.outer;
    out.outer_radii = in.outer_radii;
    out.inner = in.inner;
    out.inner_radii = in.inner_radii;
    out.clip = in.clip;
    out.round_clip = in.round_clip;
    out.round_radii = in.round_radii;
#ifdef TURNED
    out.turn = in.turn;
    out.lean = in.lean.xy;
#else
    out.turn = float4(1.0, 0.0, 0.0, 0.0);
    out.lean = float2(0.0);
#endif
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

// How much of a pixel a corner of a radius of up to a pixel leaves out: what
// of the corner's square is in the pixel and not in the circle, summed over
// eight strips across, each exact down its middle. The edge of so small a
// circle is not straight across a pixel, as `corner` takes it.
static float small_corner(float2 p, float2 center, float2 out_, float radius) {
    if (radius <= 0.0 || radius > 1.0) {
        return 0.0;
    }

    float2 d = (p - center) * out_;
    float2 from = clamp(d - 0.5, 0.0, radius);
    float2 to = clamp(d + 0.5, 0.0, radius);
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
static float corner(float covered, float2 p, float2 center, float2 out_, float radius) {
    float2 d = (p - center) * out_;
    if (radius > 1.0 && d.x > 0.0 && d.y > 0.0) {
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
    c -= small_corner(p, r.xy + radii.x, float2(-1.0, -1.0), radii.x)
        + small_corner(p, float2(r.z - radii.y, r.y + radii.y), float2(1.0, -1.0), radii.y)
        + small_corner(p, r.zw - radii.z, float2(1.0, 1.0), radii.z)
        + small_corner(p, float2(r.x + radii.w, r.w - radii.w), float2(-1.0, 1.0), radii.w);
    return max(c, 0.0);
}

// How much of a pixel is on the inner side of an edge its center is this far
// inside of, n how far the edge's normal goes across and down: exact, as the
// software canvas's area is.
static float side(float d, float2 n) {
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
static float leaning_corner(float covered, float2 p, float2 center, float2 out_, float radius, float k) {
    float2 d = (p - center) * out_;
    if (radius > 0.0 && d.x > 0.0 && d.y > 0.0) {
        float far = length(d);
        float2 g = d / far * out_;
        return min(covered, clamp((radius - far) / length(float2(g.x, g.y - k * g.x)) + 0.5, 0.0, 1.0));
    }

    return covered;
}

// The coverage of a rounded rectangle in a turned quad's own pixels.
static float leaning_cover(float2 p, float4 r, float4 radii, float4 turn, float k) {
    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    float s = 1.0 / sqrt(1.0 + k * k);
    float2 across = abs(float2(turn.x + k * turn.y, turn.y - k * turn.x)) * s;
    float2 down = abs(turn.yx);
    float c = max(side((p.x - r.x) * s, across) + side((r.z - p.x) * s, across) - 1.0, 0.0)
        * max(side(p.y - r.y, down) + side(r.w - p.y, down) - 1.0, 0.0);
    if (c <= 0.0) {
        return 0.0;
    }

    c = leaning_corner(c, p, r.xy + radii.x, float2(-1.0, -1.0), radii.x, k);
    c = leaning_corner(c, p, float2(r.z - radii.y, r.y + radii.y), float2(1.0, -1.0), radii.y, k);
    c = leaning_corner(c, p, r.zw - radii.z, float2(1.0, 1.0), radii.z, k);
    c = leaning_corner(c, p, float2(r.x + radii.w, r.w - radii.w), float2(-1.0, 1.0), radii.w, k);
    return c;
}

// The place of a pixel of the window in a turned quad's own.
static float2 turned(float2 p, float4 turn, float k) {
    float2 d = p - turn.zw;
    float down = dot(d, float2(-turn.y, turn.x));
    return float2(dot(d, turn.xy) - k * down, down);
}

// The coverage of a rounded rectangle of the quad's, level or turned.
static float covered(float2 p, float4 r, float4 radii, float4 turn, float2 lean) {
    return lean.y > 0.5 ? leaning_cover(p, r, radii, turn, lean.x) : cover(p, r, radii);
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
// the lines by sampling. Its sigma is given across and down, in the shape's
// own space: one that leans is blurred before it leans, as the software back
// end blurs it.
static float blurred(float2 p, float4 r, float4 radii, float2 sigma, float4 turn, float2 lean) {
    if (min(sigma.x, sigma.y) <= 0.0) {
        return covered(p, r, radii, turn, lean);
    }

    if (r.z <= r.x || r.w <= r.y) {
        return 0.0;
    }

    float2 unit = 0.70710678 / sigma;
    if (all(radii == float4(0.0))) {
        float2 across = below((float2(r.z, r.x) - p.x) * unit.x);
        float2 down = below((float2(r.w, r.y) - p.y) * unit.y);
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
    float before = below(float2((low - p.y) * unit.y, 0.0)).x;
    for (int i = 0; i < steps; i++) {
        float y = low + (float(i) + 0.5) * tall;
        float after = below(float2((low + float(i + 1) * tall - p.y) * unit.y, 0.0)).x;
        float left = r.x + inset(y, r, radii.x, radii.w);
        float right = r.z - inset(y, r, radii.y, radii.z);
        float2 across = below((float2(right, left) - p.x) * unit.x);
        sum += max(across.x - across.y, 0.0) * (after - before);
        before = after;
    }

    return sum;
}

// A color rounded to eight bits a channel, as the software canvas keeps it.
static float4 eighth(float4 c) {
    return floor(c * 255.0 + 0.5) / 255.0;
}

static float hard_light(float s, float b) {
    return s <= 0.5 ? b * 2.0 * s : b + (2.0 * s - 1.0) - b * (2.0 * s - 1.0);
}

// A channel of a separable blend mode, what is under it b and the source s,
// both straight (Sable.Drawing's blendChannel).
static float blended_channel(int mode, float b, float s) {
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

static float luminosity(float3 c) {
    return dot(c, float3(0.3, 0.59, 0.11));
}

static float saturation(float3 c) {
    return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

// The color with this luminosity, brought back within 0 to 1.
static float3 with_luminosity(float3 c, float l) {
    float3 moved = c + (l - luminosity(c));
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

    return max(lum + (moved - lum) * k, float3(0.0));
}

static float3 with_saturation(float3 c, float s) {
    float low = min(min(c.r, c.g), c.b);
    float high = max(max(c.r, c.g), c.b);
    return high > low ? (c - low) * (s / (high - low)) : float3(0.0);
}

// The source on what is under it by a mode, both premultiplied, as the
// software canvas composites them (Sable.Drawing's composite).
static float4 composite(float4 s, float4 d, int mode) {
    if (mode < 13) {
        // Porter and Duff's operators: how much of each is kept.
        float2 f = float2(1.0, 1.0 - s.a);
        if (mode == 0) {
            f = float2(0.0, 0.0);
        } else if (mode == 1) {
            f = float2(1.0, 0.0);
        } else if (mode == 2) {
            f = float2(0.0, 1.0);
        } else if (mode == 4) {
            f = float2(1.0 - d.a, 1.0);
        } else if (mode == 5) {
            f = float2(d.a, 0.0);
        } else if (mode == 6) {
            f = float2(0.0, s.a);
        } else if (mode == 7) {
            f = float2(1.0 - d.a, 0.0);
        } else if (mode == 8) {
            f = float2(0.0, 1.0 - s.a);
        } else if (mode == 9) {
            f = float2(d.a, 1.0 - s.a);
        } else if (mode == 10) {
            f = float2(1.0 - d.a, s.a);
        } else if (mode == 11) {
            f = float2(1.0 - d.a, 1.0 - s.a);
        } else if (mode == 12) {
            f = float2(1.0, 1.0);
        }

        return min(s * f.x + d * f.y, float4(1.0));
    }

    float3 made = s.rgb * (1.0 - d.a) + d.rgb * (1.0 - s.a);
    float both = s.a * d.a;
    if (both > 0.0) {
        float3 cs = s.rgb / s.a;
        float3 cb = d.rgb / d.a;
        float3 b;
        if (mode == 24) {
            b = with_luminosity(with_saturation(cs, saturation(cb)), luminosity(cb));
        } else if (mode == 25) {
            b = with_luminosity(with_saturation(cb, saturation(cs)), luminosity(cb));
        } else if (mode == 26) {
            b = with_luminosity(cs, luminosity(cb));
        } else if (mode == 27) {
            b = with_luminosity(cb, luminosity(cs));
        } else {
            b = float3(blended_channel(mode, cb.r, cs.r), blended_channel(mode, cb.g, cs.g), blended_channel(mode, cb.b, cs.b));
        }

        made += both * b;
    }

    return min(float4(made, s.a + d.a * (1.0 - s.a)), float4(1.0));
}

// What put over what is under it gives the two composited, which may be drawn
// elsewhere. Its alpha is the source's, or as much more as the light added
// takes: a color is no more than its alpha.
static float4 mixed(float4 s, float4 d, int mode) {
    float3 made = composite(s, d, mode).rgb;
    float3 lighter = clamp((made - d.rgb) / max(float3(1.0) - d.rgb, float3(0.0001)), float3(0.0), float3(1.0));
    float a = max(s.a, max(max(lighter.r, lighter.g), lighter.b));
    return float4(clamp(made - d.rgb * (1.0 - a), float3(0.0), float3(a)), a);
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

// A color matrix on a premultiplied color, as the software back end puts
// a filter's color function: on the straight color, clamped, and
// premultiplied again.
static float4 matrixed(float4 c, float4 red, float4 green, float4 blue, float4 alpha, float4 offsets) {
    if (c.a <= 0.0 && offsets.a <= 0.0) {
        return float4(0.0);
    }

    float4 straight = float4(c.a > 0.0 ? c.rgb / c.a : float3(0.0), c.a);
    float4 made = clamp(float4(dot(red, straight), dot(green, straight), dot(blue, straight), dot(alpha, straight)) + offsets, 0.0, 1.0);
    return float4(made.rgb * made.a, made.a);
}

// The Mitchell–Netravali cubic (B = C = 1/3) weights of the four texels
// about a point t of the way from the second to the third.
static float4 mitchell(float t) {
    float4 x = float4(1.0 + t, t, 1.0 - t, 2.0 - t);
    float4 inner_ = ((7.0 * x - 12.0) * x * x + 16.0 / 3.0) / 6.0;
    float4 outer_ = (((-7.0 / 3.0) * x + 12.0) * x * x - 20.0 * x + 32.0 / 3.0) / 6.0;
    return float4(outer_.x, inner_.y, inner_.z, outer_.w);
}

// The image at a place, from the sixteen texels about it, the edge texels of
// the part read taken again past it: each channel clamped to 0 and the alpha, as the
// software back end samples.
static float4 bicubic(texture2d<float> from, float2 at, float4 part) {
    float2 u = at - 0.5;
    float2 first = floor(u);
    float4 wx = mitchell(u.x - first.x);
    float4 wy = mitchell(u.y - first.y);
    float4 sum = float4(0.0);
    for (int j = 0; j < 4; j++) {
        for (int i = 0; i < 4; i++) {
            int2 p = clamp(int2(first) + int2(i - 1, j - 1), int2(part.xy), int2(part.zw) - 1);
            sum += wx[i] * wy[j] * from.read(uint2(p));
        }
    }

    float a = clamp(sum.a, 0.0, 1.0);
    return float4(clamp(sum.rgb, float3(0.0), float3(a)), a);
}

static float3 encoded(float3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, float3(0.0)), float3(1.0 / 2.4)) - 0.055, step(float3(0.0031308), c));
}

// A texel of a texture of the caller's as the interface has colors.
static float4 taken(texture2d<float> from, int2 p, float4 params) {
    float4 c = clamp(from.read(uint2(p)), 0.0, 1.0);
    bool straight = params.z > 0.5;
    if (params.w > 0.5) {
        c.rgb = encoded(straight ? c.rgb : (c.a > 0.0 ? min(c.rgb / c.a, float3(1.0)) : float3(0.0)));
        straight = true;
    }

    return straight ? float4(c.rgb * c.a, c.a) : c;
}

// A texture of the caller's at a place of it, as `bicubic` reads an image:
// each texel is made the interface's before it is mixed with others, which a
// sampler has no way to.
static float4 mixture(texture2d<float> from, float2 at, float4 part, float2 wanted, float4 params) {
    float2 size = float2(from.get_width(), from.get_height());
    int how = int(params.y + 0.5);
    if (how == 3) {
        how = all(size == wanted) ? 0 : 2;
    }

    if (how == 0) {
        return taken(from, int2(clamp(floor(at), part.xy, part.zw - 1.0)), params);
    }

    float2 first = floor(at - 0.5);
    float2 t = at - 0.5 - first;
    float4 wx = how == 1 ? float4(0.0, 1.0 - t.x, t.x, 0.0) : mitchell(t.x);
    float4 wy = how == 1 ? float4(0.0, 1.0 - t.y, t.y, 0.0) : mitchell(t.y);
    int start = how == 1 ? 1 : 0;
    float4 sum = float4(0.0);
    for (int j = start; j < 4 - start; j++) {
        for (int i = start; i < 4 - start; i++) {
            sum += wx[i] * wy[j] * taken(from, clamp(int2(first) + int2(i - 1, j - 1), int2(part.xy), int2(part.zw) - 1), params);
        }
    }

    float a = clamp(sum.a, 0.0, 1.0);
    return float4(clamp(sum.rgb, float3(0.0), float3(a)), a);
}

// A gradient's parameter at a point of its own space, as the software back
// end works it out; y is 0 where no circle of a radial one passes.
static float2 parameter(float2 q, int kind, float4 params, float4 inner_radii) {
    if (kind == 1) {
        return float2(q.x, 1.0);
    }

    if (kind == 5) {
        float turn = 6.28318530718;
        float angle = atan2(q.y, q.x) - inner_radii.z;
        angle -= floor(angle / turn) * turn;
        return float2(angle / inner_radii.w, 1.0);
    }

    // |q - t·cd| = r0 + t·dr: a·t² - 2b·t + c = 0.
    float dr = kind == 2 ? 1.0 : (kind == 3 ? -1.0 : 0.0);
    float r0 = params.w;
    float a = params.z;
    float b = dot(q, inner_radii.zw) + r0 * dr;
    float c = dot(q, q) - r0 * r0;
    if (a == 0.0) {
        if (b == 0.0) {
            return float2(0.0);
        }

        float t = c / (2.0 * b);
        return float2(t, r0 + t * dr >= 0.0 ? 1.0 : 0.0);
    }

    float d = b * b - a * c;
    if (d < 0.0) {
        return float2(0.0);
    }

    float root = sqrt(d);
    float t1 = (b + root) / a;
    float t2 = (b - root) / a;
    float high = max(t1, t2);
    float low = min(t1, t2);
    if (r0 + high * dr >= 0.0) {
        return float2(high, 1.0);
    }

    return float2(low, r0 + low * dr >= 0.0 ? 1.0 : 0.0);
}

// A gradient's color at the pixel, premultiplied, from its ramp.
static float4 gradient(texture2d<float> ramp, sampler smooth, float2 p, int kind, int spread, float4 params, float4 inner, float4 inner_radii) {
    float2 q = float2(inner.x * p.x + inner.z * p.y + inner_radii.x, inner.y * p.x + inner.w * p.y + inner_radii.y);
    float2 found = parameter(q, kind, params, inner_radii);
    if (found.y < 0.5) {
        return float4(0.0);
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
    int wide = int(ramp.get_width());
    float at = s * float(wide - 1);
    int place = int(floor(at));
    float4 hard = ramp.read(uint2(place, 1));
    if (hard.r > 0.5) {
        return ramp.read(uint2(at - float(place) < hard.g ? place : min(place + 1, wide - 1), 0));
    }

    return ramp.sample(smooth, float2((at + 0.5) / float(wide), 0.25), level(0.0));
}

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
//      the place of what is there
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

fragment float4 ui_fragment(Covered in [[stage_in]], constant Images& images [[buffer(0)]], constant Second& second [[buffer(1)]]) {
    float2 pixel = in.pixel;
    float inside = area(pixel, in.clip) * cover(pixel, in.round_clip, in.round_radii);
    int kind = int(in.params.x + 0.5);
    float4 made = in.color;
    float2 p = in.lean.y > 0.5 ? turned(pixel, in.turn, in.lean.x) : pixel;
    if (kind == 8) {
        float c = inside;
        if (in.params.z > 0.5) {
            c *= texel(images.atlas, floor(pixel + in.inner.zw)).r;
        }

        float4 under = texel(second.image, floor(pixel + in.inner_radii.xy));
        float4 over = eighth(texel(images.image, floor(pixel + in.inner.xy)) * in.color);
        int mode = int(in.params.y + 0.5);
        return in.params.w > 0.5 ? mixed(over, under, mode) * c : mix(under, composite(over, under, mode), c);
    }

    if (kind == 0) {
        made *= max(covered(p, in.outer, in.outer_radii, in.turn, in.lean) - covered(p, in.inner, in.inner_radii, in.turn, in.lean), 0.0);
    } else if (kind == 1) {
        made *= texel(images.atlas, floor(pixel + in.inner.xy)).r;
    } else if (kind == 2) {
        float2 size = float2(images.image.get_width(), images.image.get_height());
        float2 at = (p - in.outer.xy) * in.inner.xy + in.inner.zw;
        float4 part = in.inner_radii.z > 0.0 ? in.inner_radii : float4(0.0, 0.0, size);
        float4 found = in.params.y > 1.5
            ? bicubic(images.image, at, part)
            : in.params.y > 0.5
            ? images.image.sample(images.smooth_sampler, (in.inner_radii.z > 0.0 ? clamp(at, part.xy + 0.5, part.zw - 0.5) : at) / size, level(0.0))
            : texel(images.image, clamp(floor(at), part.xy, part.zw - 1.0));
        made *= found * covered(p, in.outer, in.outer_radii, in.turn, in.lean);
    } else if (kind == 3) {
        made *= texel(images.image, floor(pixel + in.inner.xy));
        if (in.params.y > 0.5) {
            made.rgb = linear(made.rgb);
        }

        if (in.params.z > 0.5) {
            made *= texel(images.atlas, floor(pixel + in.inner.zw)).r;
        }

        if (in.params.w > 0.5) {
            float4 mask = texel(second.image, floor(pixel + in.inner_radii.xy));
            made *= in.params.w > 1.5 ? floor(dot(mask.rgb, float3(0.2125, 0.7154, 0.0721)) * 255.0 + 0.5) / 255.0 : mask.a;
        }
    } else if (kind == 5) {
        made = blur(images.image, floor(pixel), in.outer, in.inner.xy, in.params.y, in.params.z > 0.5, int(in.params.w + 0.5), in.inner.z);
    } else if (kind == 6) {
        made = matrixed(texel(images.image, floor(pixel + in.params.yz)), in.outer, in.outer_radii, in.inner, in.inner_radii, in.color);
    } else if (kind == 7) {
        int how = int(in.params.y + 0.5);
        made *= gradient(images.image, images.smooth_sampler, pixel, how & 7, (how >> 3) & 3, in.params, in.inner, in.inner_radii);
        made *= (how & 32) != 0
            ? texel(images.atlas, floor(pixel + in.outer.xy)).r
            : covered(p, in.outer, in.outer_radii, in.turn, in.lean);
    } else if (kind == 9) {
        float2 grown = float2(images.image.get_width(), images.image.get_height()) / in.outer_radii.xy;
        float4 part = float4(floor(in.inner_radii.xy * grown), ceil(in.inner_radii.zw * grown));
        made *= mixture(images.image, ((p - in.outer.xy) * in.inner.xy + in.inner.zw) * grown, part, in.outer_radii.xy, in.params) * covered(p, in.outer, float4(0.0), in.turn, in.lean);
    } else {
        float shade = blurred(p, in.outer, in.outer_radii, in.params.yw, in.turn, in.lean);
        float box = covered(p, in.inner, in.inner_radii, in.turn, in.lean);
        if (in.params.z > 0.5 && in.params.z < 1.5) {
            shade = (1.0 - shade) * box;
        } else if (in.params.z > 1.5) {
            shade *= 1.0 - box;
        }

        made *= shade;
    }

    return made * inside;
}
