// triangle.vert and triangle.frag in the Metal Shading Language: push
// constants are [[buffer(8)]], as Platform.Graphics.Metal.MetalBindings says.

#include <metal_stdlib>

using namespace metal;

struct Push {
    float angle;
    float aspect;
};

struct Corner {
    float4 position [[position]];
    float3 colour;
};

vertex Corner triangle_vertex(uint id [[vertex_id]], constant Push& push [[buffer(8)]]) {
    float turn = push.angle + float(id) * 2.0943951;
    Corner out;
    out.position = float4(sin(turn) * 0.8 / push.aspect, cos(turn) * 0.8, 0.0, 1.0);
    out.colour = float3(id == 0, id == 1, id == 2);
    return out;
}

fragment float4 triangle_fragment(Corner in [[stage_in]]) {
    return float4(in.colour, 1.0);
}
