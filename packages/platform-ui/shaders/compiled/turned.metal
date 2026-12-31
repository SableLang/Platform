// Ui.vert: MSL 3.2, function main0
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct UiPushConstants
{
    float2 origin;
    float2 size;
};

struct main0_out
{
    float2 out_pixel [[user(locn0)]];
    float4 out_color [[user(locn1)]];
    float4 out_params [[user(locn2)]];
    float4 out_outer [[user(locn3)]];
    float4 out_outerRadii [[user(locn4)]];
    float4 out_inner [[user(locn5)]];
    float4 out_innerRadii [[user(locn6)]];
    float4 out_clip [[user(locn7)]];
    float4 out_roundClip [[user(locn8)]];
    float4 out_roundRadii [[user(locn9)]];
    float4 out_turn [[user(locn10)]];
    float2 out_lean [[user(locn11)]];
    float4 gl_Position [[position]];
};

struct main0_in
{
    float4 in_inQuad [[attribute(0)]];
    float4 in_inColor [[attribute(1)]];
    float4 in_inParams [[attribute(2)]];
    float4 in_inOuter [[attribute(3)]];
    float4 in_inOuterRadii [[attribute(4)]];
    float4 in_inInner [[attribute(5)]];
    float4 in_inInnerRadii [[attribute(6)]];
    float4 in_inClip [[attribute(7)]];
    float4 in_inRoundClip [[attribute(8)]];
    float4 in_inRoundRadii [[attribute(9)]];
    float4 in_inTurn [[attribute(10)]];
    float4 in_inLean [[attribute(11)]];
};

static inline __attribute__((always_inline))
float2 Ui_Place(float2 at, constant UiPushConstants& uiPushConstants)
{
    float2 at_1 = at;
    return (at_1 - uiPushConstants.origin) / uiPushConstants.size;
}

static inline __attribute__((always_inline))
float4 Ui_Vertex(float4 inQuad, float4 inColor, float4 inParams, float4 inOuter, float4 inOuterRadii, float4 inInner, float4 inInnerRadii, float4 inClip, float4 inRoundClip, float4 inRoundRadii, float4 inTurn, float4 inLean, int id, constant UiPushConstants& uiPushConstants, thread float2& out_pixel, thread float4& out_color, thread float4& out_params, thread float4& out_outer, thread float4& out_outerRadii, thread float4& out_inner, thread float4& out_innerRadii, thread float4& out_clip, thread float4& out_roundClip, thread float4& out_roundRadii, thread float4& out_turn, thread float2& out_lean)
{
    float4 inQuad_1 = inQuad;
    float4 inColor_1 = inColor;
    float4 inParams_1 = inParams;
    float4 inOuter_1 = inOuter;
    float4 inOuterRadii_1 = inOuterRadii;
    float4 inInner_1 = inInner;
    float4 inInnerRadii_1 = inInnerRadii;
    float4 inClip_1 = inClip;
    float4 inRoundClip_1 = inRoundClip;
    float4 inRoundRadii_1 = inRoundRadii;
    float4 inTurn_1 = inTurn;
    float4 inLean_1 = inLean;
    int id_1 = id;
    int at = (id_1 < 3) ? id_1 : ((id_1 == 3) ? 2 : ((id_1 == 4) ? 1 : 3));
    float2 corner = float2(float(at & 1), float(at >> 1));
    out_pixel = mix(inQuad_1.xy, inQuad_1.zw, corner);
    out_color = inColor_1;
    out_params = inParams_1;
    out_outer = inOuter_1;
    out_outerRadii = inOuterRadii_1;
    out_inner = inInner_1;
    out_innerRadii = inInnerRadii_1;
    out_clip = inClip_1;
    out_roundClip = inRoundClip_1;
    out_roundRadii = inRoundRadii_1;
    out_turn = inTurn_1;
    out_lean = inLean_1.xy;
    float2 place = Ui_Place(out_pixel, uiPushConstants);
    return float4((place.x * 2.0) - 1.0, 1.0 - (place.y * 2.0), 0.0, 1.0);
}

vertex main0_out main0(main0_in in [[stage_in]], constant UiPushConstants& uiPushConstants [[buffer(8)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    float4 _161 = Ui_Vertex(in.in_inQuad, in.in_inColor, in.in_inParams, in.in_inOuter, in.in_inOuterRadii, in.in_inInner, in.in_inInnerRadii, in.in_inClip, in.in_inRoundClip, in.in_inRoundRadii, in.in_inTurn, in.in_inLean, int(gl_VertexIndex), uiPushConstants, out.out_pixel, out.out_color, out.out_params, out.out_outer, out.out_outerRadii, out.out_inner, out.out_innerRadii, out.out_clip, out.out_roundClip, out.out_roundRadii, out.out_turn, out.out_lean);
    out.gl_Position = _161;
    return out;
}

