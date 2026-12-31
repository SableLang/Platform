// Ui.frag: MSL 3.2, function main0
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct spvDescriptorSetBuffer0
{
    texture2d<float> atlas [[id(0)]];
    texture2d<float> image [[id(1)]];
    sampler smoothly [[id(2)]];
};

struct spvDescriptorSetBuffer1
{
    texture2d<float> second [[id(0)]];
};

struct main0_out
{
    float4 out_result [[color(0)]];
};

struct main0_in
{
    float2 in_pixel [[user(locn0)]];
    float4 in_color [[user(locn1), flat]];
    float4 in_params [[user(locn2), flat]];
    float4 in_outer [[user(locn3), flat]];
    float4 in_outerRadii [[user(locn4), flat]];
    float4 in_inner [[user(locn5), flat]];
    float4 in_innerRadii [[user(locn6), flat]];
    float4 in_clip [[user(locn7), flat]];
    float4 in_roundClip [[user(locn8), flat]];
    float4 in_roundRadii [[user(locn9), flat]];
    float4 in_turn [[user(locn10), flat]];
    float2 in_lean [[user(locn11), flat]];
};

static inline __attribute__((always_inline))
float Ui_Area(float2 p, float4 r)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float2 d = fast::max(fast::min(p_1 + float2(0.5), r_1.zw) - fast::max(p_1 - float2(0.5), r_1.xy), float2(0.0));
    return d.x * d.y;
}

static inline __attribute__((always_inline))
float Ui_Corner(float covered, float2 p, float2 center, float2 toward, float radius)
{
    float covered_1 = covered;
    float2 p_1 = p;
    float2 center_1 = center;
    float2 toward_1 = toward;
    float radius_1 = radius;
    float2 d = (p_1 - center_1) * toward_1;
    if (((radius_1 > 1.0) && (d.x > 0.0)) && (d.y > 0.0))
    {
        return fast::min(covered_1, fast::clamp((radius_1 - length(d)) + 0.5, 0.0, 1.0));
    }
    return covered_1;
}

static inline __attribute__((always_inline))
float Ui_SmallCorner(float2 p, float2 center, float2 toward, float radius)
{
    float2 p_1 = p;
    float2 center_1 = center;
    float2 toward_1 = toward;
    float radius_1 = radius;
    if ((radius_1 <= 0.0) || (radius_1 > 1.0))
    {
        return 0.0;
    }
    float2 d = (p_1 - center_1) * toward_1;
    float2 from = fast::clamp(d - float2(0.5), float2(0.0), float2(radius_1));
    float2 to = fast::clamp(d + float2(0.5), float2(0.0), float2(radius_1));
    float wide = (to.x - from.x) / 8.0;
    if ((wide <= 0.0) || (to.y <= from.y))
    {
        return 0.0;
    }
    float missing = 0.0;
    int i_limit = 8;
    for (int i = 0; i < i_limit; i = int(uint(i) + uint(1)))
    {
        float x = from.x + ((float(i) + 0.5) * wide);
        missing += (to.y - fast::clamp(sqrt(fast::max((radius_1 * radius_1) - (x * x), 0.0)), from.y, to.y));
    }
    return missing * wide;
}

static inline __attribute__((always_inline))
float Ui_Cover(float2 p, float4 r, float4 radii)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float4 radii_1 = radii;
    float c = Ui_Area(p_1, r_1);
    if (c <= 0.0)
    {
        return 0.0;
    }
    c = Ui_Corner(c, p_1, r_1.xy + float2(radii_1.x), float2(-1.0, -1.0), radii_1.x);
    c = Ui_Corner(c, p_1, float2(r_1.z - radii_1.y, r_1.y + radii_1.y), float2(1.0, -1.0), radii_1.y);
    c = Ui_Corner(c, p_1, r_1.zw - float2(radii_1.z), float2(1.0), radii_1.z);
    c = Ui_Corner(c, p_1, float2(r_1.x + radii_1.w, r_1.w - radii_1.w), float2(-1.0, 1.0), radii_1.w);
    float missing = Ui_SmallCorner(p_1, r_1.xy + float2(radii_1.x), float2(-1.0, -1.0), radii_1.x);
    missing += Ui_SmallCorner(p_1, float2(r_1.z - radii_1.y, r_1.y + radii_1.y), float2(1.0, -1.0), radii_1.y);
    missing += Ui_SmallCorner(p_1, r_1.zw - float2(radii_1.z), float2(1.0), radii_1.z);
    missing += Ui_SmallCorner(p_1, float2(r_1.x + radii_1.w, r_1.w - radii_1.w), float2(-1.0, 1.0), radii_1.w);
    c -= missing;
    return fast::max(c, 0.0);
}

static inline __attribute__((always_inline))
float2 Ui_Turned(float2 p, float4 turn, float k)
{
    float2 p_1 = p;
    float4 turn_1 = turn;
    float k_1 = k;
    float2 d = p_1 - turn_1.zw;
    float down = dot(d, float2(-turn_1.y, turn_1.x));
    return float2(dot(d, turn_1.xy) - (k_1 * down), down);
}

static inline __attribute__((always_inline))
float4 Ui_Eighth(float4 c)
{
    float4 c_1 = c;
    return floor((c_1 * float4(255.0)) + float4(0.5)) / float4(255.0);
}

static inline __attribute__((always_inline))
float Ui_Saturation(float3 c)
{
    float3 c_1 = c;
    return fast::max(fast::max(c_1.x, c_1.y), c_1.z) - fast::min(fast::min(c_1.x, c_1.y), c_1.z);
}

static inline __attribute__((always_inline))
float3 Ui_WithSaturation(float3 c, float s)
{
    float3 c_1 = c;
    float s_1 = s;
    float low = fast::min(fast::min(c_1.x, c_1.y), c_1.z);
    float high = fast::max(fast::max(c_1.x, c_1.y), c_1.z);
    return select(float3(0.0), (c_1 - float3(low)) * float3(s_1 / (high - low)), bool3(high > low));
}

static inline __attribute__((always_inline))
float Ui_Luminosity(float3 c)
{
    float3 c_1 = c;
    return dot(c_1, float3(0.300000011920928955078125, 0.589999973773956298828125, 0.10999999940395355224609375));
}

static inline __attribute__((always_inline))
float3 Ui_WithLuminosity(float3 c, float l)
{
    float3 c_1 = c;
    float l_1 = l;
    float3 moved = c_1 + float3(l_1 - Ui_Luminosity(c_1));
    float lum = Ui_Luminosity(moved);
    float low = fast::min(fast::min(moved.x, moved.y), moved.z);
    float high = fast::max(fast::max(moved.x, moved.y), moved.z);
    float k = 1.0;
    if ((low < 0.0) && ((lum - low) != 0.0))
    {
        k = lum / (lum - low);
    }
    if ((high > 1.0) && ((high - lum) != 0.0))
    {
        k *= ((1.0 - lum) / (high - lum));
    }
    return fast::max(float3(lum) + ((moved - float3(lum)) * float3(k)), float3(0.0));
}

static inline __attribute__((always_inline))
float Ui_HardLight(float s, float b)
{
    float s_1 = s;
    float b_1 = b;
    return (s_1 <= 0.5) ? ((b_1 * 2.0) * s_1) : ((b_1 + ((2.0 * s_1) - 1.0)) - (b_1 * ((2.0 * s_1) - 1.0)));
}

static inline __attribute__((always_inline))
float Ui_BlendedChannel(int mode, float b, float s)
{
    int mode_1 = mode;
    float b_1 = b;
    float s_1 = s;
    if (mode_1 == 13)
    {
        return b_1 * s_1;
    }
    else
    {
        if (mode_1 == 14)
        {
            return (b_1 + s_1) - (b_1 * s_1);
        }
        else
        {
            if (mode_1 == 15)
            {
                return Ui_HardLight(b_1, s_1);
            }
            else
            {
                if (mode_1 == 16)
                {
                    return fast::min(b_1, s_1);
                }
                else
                {
                    if (mode_1 == 17)
                    {
                        return fast::max(b_1, s_1);
                    }
                    else
                    {
                        if (mode_1 == 18)
                        {
                            return (b_1 <= 0.0) ? 0.0 : ((s_1 >= 1.0) ? 1.0 : fast::min(b_1 / (1.0 - s_1), 1.0));
                        }
                        else
                        {
                            if (mode_1 == 19)
                            {
                                return (b_1 >= 1.0) ? 1.0 : ((s_1 <= 0.0) ? 0.0 : (1.0 - fast::min((1.0 - b_1) / s_1, 1.0)));
                            }
                            else
                            {
                                if (mode_1 == 20)
                                {
                                    return Ui_HardLight(s_1, b_1);
                                }
                                else
                                {
                                    if (mode_1 == 21)
                                    {
                                        if (s_1 <= 0.5)
                                        {
                                            return b_1 - (((1.0 - (2.0 * s_1)) * b_1) * (1.0 - b_1));
                                        }
                                        float d = (b_1 <= 0.25) ? (((((16.0 * b_1) - 12.0) * b_1) + 4.0) * b_1) : sqrt(b_1);
                                        return b_1 + (((2.0 * s_1) - 1.0) * (d - b_1));
                                    }
                                    else
                                    {
                                        if (mode_1 == 22)
                                        {
                                            return abs(b_1 - s_1);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    return (b_1 + s_1) - ((2.0 * b_1) * s_1);
}

static inline __attribute__((always_inline))
float4 Ui_Composite(float4 s, float4 d, int mode)
{
    float4 s_1 = s;
    float4 d_1 = d;
    int mode_1 = mode;
    if (mode_1 < 13)
    {
        float2 f = float2(1.0, 1.0 - s_1.w);
        if (mode_1 == 0)
        {
            f = float2(0.0);
        }
        else
        {
            if (mode_1 == 1)
            {
                f = float2(1.0, 0.0);
            }
            else
            {
                if (mode_1 == 2)
                {
                    f = float2(0.0, 1.0);
                }
                else
                {
                    if (mode_1 == 4)
                    {
                        f = float2(1.0 - d_1.w, 1.0);
                    }
                    else
                    {
                        if (mode_1 == 5)
                        {
                            f = float2(d_1.w, 0.0);
                        }
                        else
                        {
                            if (mode_1 == 6)
                            {
                                f = float2(0.0, s_1.w);
                            }
                            else
                            {
                                if (mode_1 == 7)
                                {
                                    f = float2(1.0 - d_1.w, 0.0);
                                }
                                else
                                {
                                    if (mode_1 == 8)
                                    {
                                        f = float2(0.0, 1.0 - s_1.w);
                                    }
                                    else
                                    {
                                        if (mode_1 == 9)
                                        {
                                            f = float2(d_1.w, 1.0 - s_1.w);
                                        }
                                        else
                                        {
                                            if (mode_1 == 10)
                                            {
                                                f = float2(1.0 - d_1.w, s_1.w);
                                            }
                                            else
                                            {
                                                if (mode_1 == 11)
                                                {
                                                    f = float2(1.0 - d_1.w, 1.0 - s_1.w);
                                                }
                                                else
                                                {
                                                    if (mode_1 == 12)
                                                    {
                                                        f = float2(1.0);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        return fast::min((s_1 * float4(f.x)) + (d_1 * float4(f.y)), float4(1.0));
    }
    float3 made = (s_1.xyz * float3(1.0 - d_1.w)) + (d_1.xyz * float3(1.0 - s_1.w));
    float both = s_1.w * d_1.w;
    if (both > 0.0)
    {
        float3 cs = s_1.xyz / float3(s_1.w);
        float3 cb = d_1.xyz / float3(d_1.w);
        float3 b = float3(0.0);
        if (mode_1 == 24)
        {
            b = Ui_WithLuminosity(Ui_WithSaturation(cs, Ui_Saturation(cb)), Ui_Luminosity(cb));
        }
        else
        {
            if (mode_1 == 25)
            {
                b = Ui_WithLuminosity(Ui_WithSaturation(cb, Ui_Saturation(cs)), Ui_Luminosity(cb));
            }
            else
            {
                if (mode_1 == 26)
                {
                    b = Ui_WithLuminosity(cs, Ui_Luminosity(cb));
                }
                else
                {
                    if (mode_1 == 27)
                    {
                        b = Ui_WithLuminosity(cb, Ui_Luminosity(cs));
                    }
                    else
                    {
                        b = float3(Ui_BlendedChannel(mode_1, cb.x, cs.x), Ui_BlendedChannel(mode_1, cb.y, cs.y), Ui_BlendedChannel(mode_1, cb.z, cs.z));
                    }
                }
            }
        }
        made += (float3(both) * b);
    }
    return fast::min(float4(made, s_1.w + (d_1.w * (1.0 - s_1.w))), float4(1.0));
}

static inline __attribute__((always_inline))
float4 Ui_Mixed(float4 s, float4 d, int mode)
{
    float4 s_1 = s;
    float4 d_1 = d;
    int mode_1 = mode;
    float3 made = Ui_Composite(s_1, d_1, mode_1).xyz;
    float3 lighter = fast::clamp((made - d_1.xyz) / fast::max(float3(1.0) - d_1.xyz, float3(9.9999997473787516355514526367188e-05)), float3(0.0), float3(1.0));
    float a = fast::max(s_1.w, fast::max(fast::max(lighter.x, lighter.y), lighter.z));
    return float4(fast::clamp(made - (d_1.xyz * float3(1.0 - a)), float3(0.0), float3(a)), a);
}

static inline __attribute__((always_inline))
float Ui_Side(float d, float2 n)
{
    float d_1 = d;
    float2 n_1 = n;
    float a = fast::max(n_1.x, n_1.y);
    float b = fast::min(n_1.x, n_1.y);
    float far = (a + b) * 0.5;
    if (abs(d_1) >= far)
    {
        return float(d_1 > 0.0);
    }
    if (abs(d_1) <= ((a - b) * 0.5))
    {
        return 0.5 + (d_1 / a);
    }
    float past = far - abs(d_1);
    float part = (past * past) / ((2.0 * a) * b);
    return (d_1 > 0.0) ? (1.0 - part) : part;
}

static inline __attribute__((always_inline))
float Ui_LeaningCorner(float covered, float2 p, float2 center, float2 toward, float radius, float k)
{
    float covered_1 = covered;
    float2 p_1 = p;
    float2 center_1 = center;
    float2 toward_1 = toward;
    float radius_1 = radius;
    float k_1 = k;
    float2 d = (p_1 - center_1) * toward_1;
    if (((radius_1 > 0.0) && (d.x > 0.0)) && (d.y > 0.0))
    {
        float far = length(d);
        float2 g = (d / float2(far)) * toward_1;
        return fast::min(covered_1, fast::clamp(((radius_1 - far) / length(float2(g.x, g.y - (k_1 * g.x)))) + 0.5, 0.0, 1.0));
    }
    return covered_1;
}

static inline __attribute__((always_inline))
float Ui_LeaningCover(float2 p, float4 r, float4 radii, float4 turn, float k)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float4 radii_1 = radii;
    float4 turn_1 = turn;
    float k_1 = k;
    if ((r_1.z <= r_1.x) || (r_1.w <= r_1.y))
    {
        return 0.0;
    }
    float s = 1.0 / sqrt(1.0 + (k_1 * k_1));
    float2 across = abs(float2(turn_1.x + (k_1 * turn_1.y), turn_1.y - (k_1 * turn_1.x))) * float2(s);
    float2 down = abs(turn_1.yx);
    float wide = fast::max((Ui_Side((p_1.x - r_1.x) * s, across) + Ui_Side((r_1.z - p_1.x) * s, across)) - 1.0, 0.0);
    float c = wide * fast::max((Ui_Side(p_1.y - r_1.y, down) + Ui_Side(r_1.w - p_1.y, down)) - 1.0, 0.0);
    if (c <= 0.0)
    {
        return 0.0;
    }
    c = Ui_LeaningCorner(c, p_1, r_1.xy + float2(radii_1.x), float2(-1.0, -1.0), radii_1.x, k_1);
    c = Ui_LeaningCorner(c, p_1, float2(r_1.z - radii_1.y, r_1.y + radii_1.y), float2(1.0, -1.0), radii_1.y, k_1);
    c = Ui_LeaningCorner(c, p_1, r_1.zw - float2(radii_1.z), float2(1.0), radii_1.z, k_1);
    c = Ui_LeaningCorner(c, p_1, float2(r_1.x + radii_1.w, r_1.w - radii_1.w), float2(-1.0, 1.0), radii_1.w, k_1);
    return c;
}

static inline __attribute__((always_inline))
float Ui_Covered(float2 p, float4 r, float4 radii, thread float4& in_turn, thread float2& in_lean)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float4 radii_1 = radii;
    float cond;
    if (in_lean.y > 0.5)
    {
        cond = Ui_LeaningCover(p_1, r_1, radii_1, in_turn, in_lean.x);
    }
    else
    {
        cond = Ui_Cover(p_1, r_1, radii_1);
    }
    return cond;
}

static inline __attribute__((always_inline))
float4 Ui_Mitchell(float t)
{
    float t_1 = t;
    float4 x = float4(1.0 + t_1, t_1, 1.0 - t_1, 2.0 - t_1);
    float4 near = (((((float4(7.0) * x) - float4(12.0)) * x) * x) + float4(5.333333492279052734375)) / float4(6.0);
    float4 far = ((((((float4(-2.3333332538604736328125) * x) + float4(12.0)) * x) * x) - (float4(20.0) * x)) + float4(10.66666698455810546875)) / float4(6.0);
    return float4(far.x, near.y, near.z, far.w);
}

static inline __attribute__((always_inline))
float4 Ui_Bicubic(float2 at, float4 part, texture2d<float> image)
{
    float2 at_1 = at;
    float4 part_1 = part;
    float2 u = at_1 - float2(0.5);
    float2 first = floor(u);
    float4 wx = Ui_Mitchell(u.x - first.x);
    float4 wy = Ui_Mitchell(u.y - first.y);
    float4 sum = float4(0.0);
    int j_limit = 4;
    for (int j = 0; j < j_limit; j = int(uint(j) + uint(1)))
    {
        int i_limit = 4;
        for (int i = 0; i < i_limit; i = int(uint(i) + uint(1)))
        {
            int2 p = clamp(int2(uint2(int2(first)) + uint2(int2(int(uint(i) - uint(1)), int(uint(j) - uint(1))))), int2(part_1.xy), int2(uint2(int2(part_1.zw)) - uint2(int2(1))));
            int3 _1581 = int3(p, 0);
            sum += (float4(wx[i] * wy[j]) * image.read(uint2(_1581.xy), _1581.z));
        }
    }
    float a = fast::clamp(sum.w, 0.0, 1.0);
    return float4(fast::clamp(sum.xyz, float3(0.0), float3(a)), a);
}

static inline __attribute__((always_inline))
float3 Ui_Decoded(float3 c)
{
    float3 c_1 = c;
    return mix(c_1 / float3(12.9200000762939453125), powr((c_1 + float3(0.054999999701976776123046875)) / float3(1.05499994754791259765625), float3(2.400000095367431640625)), step(float3(0.040449999272823333740234375), c_1));
}

static inline __attribute__((always_inline))
float4 Ui_Fetched(float2 at, texture2d<float> image)
{
    float2 at_1 = at;
    int2 size = int2(image.get_width(), image.get_height());
    int2 p = int2(floor(at_1));
    if ((((p.x < 0) || (p.y < 0)) || (p.x >= size.x)) || (p.y >= size.y))
    {
        return float4(0.0);
    }
    int3 _1666 = int3(p, 0);
    return image.read(uint2(_1666.xy), _1666.z);
}

static inline __attribute__((always_inline))
float4 Ui_Edged(float2 p, float4 r, float2 offset, texture2d<float> image)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float2 offset_1 = offset;
    return Ui_Fetched(fast::clamp(p_1, r_1.xy, r_1.zw - float2(1.0)) + offset_1, image);
}

static inline __attribute__((always_inline))
float4 Ui_Blur(float2 p, float4 r, float2 offset, float sigma, bool down, int reach, float total, texture2d<float> image)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float2 offset_1 = offset;
    float sigma_1 = sigma;
    bool down_1 = down;
    int reach_1 = reach;
    float total_1 = total;
    float2 along = select(float2(1.0, 0.0), float2(0.0, 1.0), bool2(down_1));
    float a = exp((-0.5) / (sigma_1 * sigma_1));
    float weight = 1.0;
    float ratio = a;
    float4 sum = Ui_Edged(p_1, r_1, offset_1, image);
    bool _1734 = 1 <= reach_1;
    int d = 1;
    int d_limit = reach_1;
    bool d_more = _1734;
    for (; d_more; d_more = d < d_limit, d = int(uint(d) + uint(1)))
    {
        weight *= ratio;
        ratio *= (a * a);
        sum += (float4(weight) * (Ui_Edged(p_1 - (along * float2(float(d))), r_1, offset_1, image) + Ui_Edged(p_1 + (along * float2(float(d))), r_1, offset_1, image)));
    }
    return sum / float4(total_1);
}

static inline __attribute__((always_inline))
float4 Ui_Matrixed(float4 c, float4 red, float4 green, float4 blue, float4 alpha, float4 offsets)
{
    float4 c_1 = c;
    float4 red_1 = red;
    float4 green_1 = green;
    float4 blue_1 = blue;
    float4 alpha_1 = alpha;
    float4 offsets_1 = offsets;
    if ((c_1.w <= 0.0) && (offsets_1.w <= 0.0))
    {
        return float4(0.0);
    }
    float4 straight = float4(select(float3(0.0), c_1.xyz / float3(c_1.w), bool3(c_1.w > 0.0)), c_1.w);
    float4 made = fast::clamp(float4(dot(red_1, straight), dot(green_1, straight), dot(blue_1, straight), dot(alpha_1, straight)) + offsets_1, float4(0.0), float4(1.0));
    return float4(made.xyz * float3(made.w), made.w);
}

static inline __attribute__((always_inline))
float2 Ui_Parameter(float2 q, int kind, thread float4& in_params, thread float4& in_innerRadii)
{
    float2 q_1 = q;
    int kind_1 = kind;
    if (kind_1 == 1)
    {
        return float2(q_1.x, 1.0);
    }
    if (kind_1 == 5)
    {
        float turn = 6.283185482025146484375;
        float angle = precise::atan2(q_1.y, q_1.x) - in_innerRadii.z;
        angle -= (floor(angle / turn) * turn);
        return float2(angle / in_innerRadii.w, 1.0);
    }
    float dr = (kind_1 == 2) ? 1.0 : ((kind_1 == 3) ? (-1.0) : 0.0);
    float r0 = in_params.w;
    float a = in_params.z;
    float b = dot(q_1, in_innerRadii.zw) + (r0 * dr);
    float c = dot(q_1, q_1) - (r0 * r0);
    if (a == 0.0)
    {
        if (b == 0.0)
        {
            return float2(0.0);
        }
        float t = c / (2.0 * b);
        return float2(t, float((r0 + (t * dr)) >= 0.0));
    }
    float d = (b * b) - (a * c);
    if (d < 0.0)
    {
        return float2(0.0);
    }
    float root = sqrt(d);
    float t1 = (b + root) / a;
    float t2 = (b - root) / a;
    float high = fast::max(t1, t2);
    float low = fast::min(t1, t2);
    if ((r0 + (high * dr)) >= 0.0)
    {
        return float2(high, 1.0);
    }
    return float2(low, float((r0 + (low * dr)) >= 0.0));
}

static inline __attribute__((always_inline))
float4 Ui_Gradient(float2 p, int kind, int spread, texture2d<float> image, sampler smoothly, thread float4& in_params, thread float4& in_inner, thread float4& in_innerRadii)
{
    float2 p_1 = p;
    int kind_1 = kind;
    int spread_1 = spread;
    float2 q = float2(((in_inner.x * p_1.x) + (in_inner.z * p_1.y)) + in_innerRadii.x, ((in_inner.y * p_1.x) + (in_inner.w * p_1.y)) + in_innerRadii.y);
    float2 found = Ui_Parameter(q, kind_1, in_params, in_innerRadii);
    if (found.y < 0.5)
    {
        return float4(0.0);
    }
    float t = found.x;
    float s = fast::clamp(t, 0.0, 1.0);
    if (spread_1 == 1)
    {
        s = t - floor(t);
    }
    else
    {
        if (spread_1 == 2)
        {
            float m = t - (floor(t * 0.5) * 2.0);
            s = (m > 1.0) ? (2.0 - m) : m;
        }
    }
    int wide = int2(image.get_width(), image.get_height()).x;
    float at = s * float(int(uint(wide) - uint(1)));
    int place = int(floor(at));
    int3 _2106 = int3(int2(place, 1), 0);
    float4 hard = image.read(uint2(_2106.xy), _2106.z);
    if (hard.x > 0.5)
    {
        int3 _2137 = int3(int2(((at - float(place)) < hard.y) ? place : min(int(uint(place) + uint(1)), int(uint(wide) - uint(1))), 0), 0);
        return image.read(uint2(_2137.xy), _2137.z);
    }
    return image.sample(smoothly, float2((at + 0.5) / float(wide), 0.25), level(0.0));
}

static inline __attribute__((always_inline))
float3 Ui_Encoded(float3 c)
{
    float3 c_1 = c;
    return mix(c_1 * float3(12.9200000762939453125), (float3(1.05499994754791259765625) * powr(fast::max(c_1, float3(0.0)), float3(1.0 / 2.400000095367431640625))) - float3(0.054999999701976776123046875), step(float3(0.003130800090730190277099609375), c_1));
}

static inline __attribute__((always_inline))
float4 Ui_Taken(int2 p, texture2d<float> image, thread float4& in_params)
{
    int2 p_1 = p;
    int3 _2181 = int3(p_1, 0);
    float4 c = fast::clamp(image.read(uint2(_2181.xy), _2181.z), float4(0.0), float4(1.0));
    bool straight = in_params.z > 0.5;
    if (in_params.w > 0.5)
    {
        float3 _2215 = Ui_Encoded(select(select(float3(0.0), fast::min(c.xyz / float3(c.w), float3(1.0)), bool3(c.w > 0.0)), c.xyz, bool3(straight)));
        c = float4(_2215.x, _2215.y, _2215.z, c.w);
        straight = true;
    }
    return select(c, float4(c.xyz * float3(c.w), c.w), bool4(straight));
}

static inline __attribute__((always_inline))
float4 Ui_Mixture(float2 at, float4 part, texture2d<float> image, thread float4& in_params, thread float4& in_outerRadii)
{
    float2 at_1 = at;
    float4 part_1 = part;
    float2 size = float2(int2(image.get_width(), image.get_height()));
    int how = int(in_params.y + 0.5);
    if (how == 3)
    {
        how = all(size == in_outerRadii.xy) ? 0 : 2;
    }
    if (how == 0)
    {
        return Ui_Taken(int2(fast::clamp(floor(at_1), part_1.xy, part_1.zw - float2(1.0))), image, in_params);
    }
    float2 first = floor(at_1 - float2(0.5));
    float2 t = (at_1 - float2(0.5)) - first;
    float4 cond;
    if (how == 1)
    {
        cond = float4(0.0, 1.0 - t.x, t.x, 0.0);
    }
    else
    {
        cond = Ui_Mitchell(t.x);
    }
    float4 wx = cond;
    float4 cond_1;
    if (how == 1)
    {
        cond_1 = float4(0.0, 1.0 - t.y, t.y, 0.0);
    }
    else
    {
        cond_1 = Ui_Mitchell(t.y);
    }
    float4 wy = cond_1;
    int from = int(how == 1);
    float4 sum = float4(0.0);
    int j_limit = int(uint(4) - uint(from));
    for (int j = from; j < j_limit; j = int(uint(j) + uint(1)))
    {
        int i_limit = int(uint(4) - uint(from));
        for (int i = from; i < i_limit; i = int(uint(i) + uint(1)))
        {
            sum += (float4(wx[i] * wy[j]) * Ui_Taken(clamp(int2(uint2(int2(first)) + uint2(int2(int(uint(i) - uint(1)), int(uint(j) - uint(1))))), int2(part_1.xy), int2(uint2(int2(part_1.zw)) - uint2(int2(1)))), image, in_params));
        }
    }
    float a = fast::clamp(sum.w, 0.0, 1.0);
    return float4(fast::clamp(sum.xyz, float3(0.0), float3(a)), a);
}

static inline __attribute__((always_inline))
float2 Ui_Below(float2 x)
{
    float2 x_1 = x;
    float2 s = sign(x_1);
    float2 a = abs(x_1);
    float2 t = float2(1.0) + ((float2(0.2783930003643035888671875) + ((float2(0.23038899898529052734375) + ((float2(0.0009720000089146196842193603515625) + (float2(0.07810799777507781982421875) * a)) * a)) * a)) * a);
    t *= t;
    return float2(0.5) + (float2(0.5) * (s - (s / (t * t))));
}

static inline __attribute__((always_inline))
float Ui_Inset(float y, float4 r, float top, float bottom)
{
    float y_1 = y;
    float4 r_1 = r;
    float top_1 = top;
    float bottom_1 = bottom;
    float up = (r_1.y + top_1) - y_1;
    if ((top_1 > 0.0) && (up > 0.0))
    {
        return top_1 - sqrt(fast::max((top_1 * top_1) - (up * up), 0.0));
    }
    float down = y_1 - (r_1.w - bottom_1);
    if ((bottom_1 > 0.0) && (down > 0.0))
    {
        return bottom_1 - sqrt(fast::max((bottom_1 * bottom_1) - (down * down), 0.0));
    }
    return 0.0;
}

static inline __attribute__((always_inline))
float Ui_Blurred(float2 p, float4 r, float4 radii, float2 sigma, thread float4& in_turn, thread float2& in_lean)
{
    float2 p_1 = p;
    float4 r_1 = r;
    float4 radii_1 = radii;
    float2 sigma_1 = sigma;
    if (fast::min(sigma_1.x, sigma_1.y) <= 0.0)
    {
        return Ui_Covered(p_1, r_1, radii_1, in_turn, in_lean);
    }
    if ((r_1.z <= r_1.x) || (r_1.w <= r_1.y))
    {
        return 0.0;
    }
    float2 unit = float2(0.707106769084930419921875) / sigma_1;
    if (all(radii_1 == float4(0.0)))
    {
        float2 across = Ui_Below((float2(r_1.z, r_1.x) - float2(p_1.x)) * float2(unit.x));
        float2 down = Ui_Below((float2(r_1.w, r_1.y) - float2(p_1.y)) * float2(unit.y));
        return (across.x - across.y) * (down.x - down.y);
    }
    int steps = 16;
    float low = fast::max(p_1.y - (3.0 * sigma_1.y), r_1.y);
    float high = fast::min(p_1.y + (3.0 * sigma_1.y), r_1.w);
    if (high <= low)
    {
        return 0.0;
    }
    float tall = (high - low) / float(steps);
    float sum = 0.0;
    float before = Ui_Below(float2((low - p_1.y) * unit.y, 0.0)).x;
    int i_limit = steps;
    for (int i = 0; i < i_limit; i = int(uint(i) + uint(1)))
    {
        float y = low + ((float(i) + 0.5) * tall);
        float after = Ui_Below(float2(((low + (float(int(uint(i) + uint(1))) * tall)) - p_1.y) * unit.y, 0.0)).x;
        float left = r_1.x + Ui_Inset(y, r_1, radii_1.x, radii_1.w);
        float right = r_1.z - Ui_Inset(y, r_1, radii_1.y, radii_1.z);
        float2 across_1 = Ui_Below((float2(right, left) - float2(p_1.x)) * float2(unit.x));
        sum += (fast::max(across_1.x - across_1.y, 0.0) * (after - before));
        before = after;
    }
    return sum;
}

static inline __attribute__((always_inline))
float4 Ui_Fragment(texture2d<float> atlas, texture2d<float> image, sampler smoothly, texture2d<float> second, thread float2& in_pixel, thread float4& in_color, thread float4& in_params, thread float4& in_outer, thread float4& in_outerRadii, thread float4& in_inner, thread float4& in_innerRadii, thread float4& in_clip, thread float4& in_roundClip, thread float4& in_roundRadii, thread float4& in_turn, thread float2& in_lean)
{
    float inside = Ui_Area(in_pixel, in_clip) * Ui_Cover(in_pixel, in_roundClip, in_roundRadii);
    int kind = int(in_params.x + 0.5);
    float4 made = in_color;
    float2 cond;
    if (in_lean.y > 0.5)
    {
        cond = Ui_Turned(in_pixel, in_turn, in_lean.x);
    }
    else
    {
        cond = in_pixel;
    }
    float2 p = cond;
    if (kind == 8)
    {
        float c = inside;
        if (in_params.z > 0.5)
        {
            int3 _2818 = int3(int2(floor(in_pixel + in_inner.zw)), 0);
            c *= atlas.read(uint2(_2818.xy), _2818.z).x;
        }
        int3 _2831 = int3(int2(floor(in_pixel + in_innerRadii.xy)), 0);
        float4 under = second.read(uint2(_2831.xy), _2831.z);
        int3 _2842 = int3(int2(floor(in_pixel + in_inner.xy)), 0);
        float4 over = Ui_Eighth(image.read(uint2(_2842.xy), _2842.z) * in_color);
        int mode = int(in_params.y + 0.5);
        float4 cond_1;
        if (in_params.w > 0.5)
        {
            cond_1 = Ui_Mixed(over, under, mode) * float4(c);
        }
        else
        {
            cond_1 = mix(under, Ui_Composite(over, under, mode), float4(c));
        }
        return cond_1;
    }
    if (kind == 0)
    {
        made *= float4(fast::max(Ui_Covered(p, in_outer, in_outerRadii, in_turn, in_lean) - Ui_Covered(p, in_inner, in_innerRadii, in_turn, in_lean), 0.0));
    }
    else
    {
        if (kind == 1)
        {
            int3 _2906 = int3(int2(floor(in_pixel + in_inner.xy)), 0);
            made *= float4(atlas.read(uint2(_2906.xy), _2906.z).x);
        }
        else
        {
            if (kind == 2)
            {
                float2 size = float2(int2(image.get_width(), image.get_height()));
                float4 part = select(float4(0.0, 0.0, size), in_innerRadii, bool4(in_innerRadii.z > 0.0));
                float2 at = ((p - in_outer.xy) * in_inner.xy) + in_inner.zw;
                float4 texel;
                if (in_params.y > 1.5)
                {
                    texel = Ui_Bicubic(at, part, image);
                }
                else
                {
                    if (in_params.y > 0.5)
                    {
                        float2 within = select(at, fast::clamp(at, part.xy + float2(0.5), part.zw - float2(0.5)), bool2(in_innerRadii.z > 0.0));
                        texel = image.sample(smoothly, (within / size), level(0.0));
                    }
                    else
                    {
                        int3 _2989 = int3(int2(fast::clamp(floor(at), part.xy, part.zw - float2(1.0))), 0);
                        texel = image.read(uint2(_2989.xy), _2989.z);
                    }
                }
                made *= (texel * float4(Ui_Covered(p, in_outer, in_outerRadii, in_turn, in_lean)));
            }
            else
            {
                if (kind == 3)
                {
                    int3 _3015 = int3(int2(floor(in_pixel + in_inner.xy)), 0);
                    made *= image.read(uint2(_3015.xy), _3015.z);
                    if (in_params.y > 0.5)
                    {
                        float3 _3027 = Ui_Decoded(made.xyz);
                        made = float4(_3027.x, _3027.y, _3027.z, made.w);
                    }
                    if (in_params.z > 0.5)
                    {
                        int3 _3043 = int3(int2(floor(in_pixel + in_inner.zw)), 0);
                        made *= float4(atlas.read(uint2(_3043.xy), _3043.z).x);
                    }
                    if (in_params.w > 0.5)
                    {
                        int3 _3062 = int3(int2(floor(in_pixel + in_innerRadii.xy)), 0);
                        float4 mask = second.read(uint2(_3062.xy), _3062.z);
                        made *= float4((in_params.w > 1.5) ? (floor((dot(mask.xyz, float3(0.2125000059604644775390625, 0.7153999805450439453125, 0.07209999859333038330078125)) * 255.0) + 0.5) / 255.0) : mask.w);
                    }
                }
                else
                {
                    if (kind == 5)
                    {
                        made = Ui_Blur(floor(in_pixel), in_outer, in_inner.xy, in_params.y, in_params.z > 0.5, int(in_params.w + 0.5), in_inner.z, image);
                    }
                    else
                    {
                        if (kind == 6)
                        {
                            made = Ui_Matrixed(Ui_Fetched(in_pixel + in_params.yz, image), in_outer, in_outerRadii, in_inner, in_innerRadii, in_color);
                        }
                        else
                        {
                            if (kind == 7)
                            {
                                int how = int(in_params.y + 0.5);
                                made *= Ui_Gradient(in_pixel, how & 7, (how >> 3) & 3, image, smoothly, in_params, in_inner, in_innerRadii);
                                float cond_2;
                                if ((how & 32) != 0)
                                {
                                    int3 _3157 = int3(int2(floor(in_pixel + in_outer.xy)), 0);
                                    cond_2 = atlas.read(uint2(_3157.xy), _3157.z).x;
                                }
                                else
                                {
                                    cond_2 = Ui_Covered(p, in_outer, in_outerRadii, in_turn, in_lean);
                                }
                                made *= float4(cond_2);
                            }
                            else
                            {
                                if (kind == 9)
                                {
                                    float2 grown = float2(int2(image.get_width(), image.get_height())) / in_outerRadii.xy;
                                    float4 part_1 = float4(floor(in_innerRadii.xy * grown), ceil(in_innerRadii.zw * grown));
                                    made *= (Ui_Mixture((((p - in_outer.xy) * in_inner.xy) + in_inner.zw) * grown, part_1, image, in_params, in_outerRadii) * float4(Ui_Covered(p, in_outer, float4(0.0), in_turn, in_lean)));
                                }
                                else
                                {
                                    float shade = Ui_Blurred(p, in_outer, in_outerRadii, in_params.yw, in_turn, in_lean);
                                    float box = Ui_Covered(p, in_inner, in_innerRadii, in_turn, in_lean);
                                    if ((in_params.z > 0.5) && (in_params.z < 1.5))
                                    {
                                        shade = (1.0 - shade) * box;
                                    }
                                    else
                                    {
                                        if (in_params.z > 1.5)
                                        {
                                            shade *= (1.0 - box);
                                        }
                                    }
                                    made *= float4(shade);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    return made * float4(inside);
}

fragment main0_out main0(main0_in in [[stage_in]], const device spvDescriptorSetBuffer0& spvDescriptorSet0 [[buffer(0)]], const device spvDescriptorSetBuffer1& spvDescriptorSet1 [[buffer(1)]])
{
    main0_out out = {};
    out.out_result = Ui_Fragment(spvDescriptorSet0.atlas, spvDescriptorSet0.image, spvDescriptorSet0.smoothly, spvDescriptorSet1.second, in.in_pixel, in.in_color, in.in_params, in.in_outer, in.in_outerRadii, in.in_inner, in.in_innerRadii, in.in_clip, in.in_roundClip, in.in_roundRadii, in.in_turn, in.in_lean);
    return out;
}

