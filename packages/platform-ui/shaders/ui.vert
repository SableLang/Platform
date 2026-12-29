#version 450

// One rectangle of pixels per instance, in the pixels of the window; the
// pass says which of them it covers. GpuQuad.sb writes the instance, in this
// order, and ui.frag says what each field is for. Compiled twice: with TURNED
// an instance has two more fields, which say how it is turned, and without it
// is level. And twice more with UNIFORM, for WebGPU, which has no push
// constants: graphics-webgpu gives what is pushed as a uniform block, in the
// set after the layout's own two.

layout(location = 0) in vec4 in_quad;
layout(location = 1) in vec4 in_color;
layout(location = 2) in vec4 in_params;
layout(location = 3) in vec4 in_outer;
layout(location = 4) in vec4 in_outer_radii;
layout(location = 5) in vec4 in_inner;
layout(location = 6) in vec4 in_inner_radii;
layout(location = 7) in vec4 in_clip;
layout(location = 8) in vec4 in_round;
layout(location = 9) in vec4 in_round_radii;
#ifdef TURNED
layout(location = 10) in vec4 in_turn;
layout(location = 11) in vec4 in_lean;
#endif

#ifdef UNIFORM
layout(set = 2, binding = 0) uniform Push {
#else
layout(push_constant) uniform Push {
#endif
    vec2 origin;
    vec2 size;
} push;

layout(location = 0) out vec2 pixel;
layout(location = 1) flat out vec4 color;
layout(location = 2) flat out vec4 params;
layout(location = 3) flat out vec4 outer;
layout(location = 4) flat out vec4 outer_radii;
layout(location = 5) flat out vec4 inner;
layout(location = 6) flat out vec4 inner_radii;
layout(location = 7) flat out vec4 clip;
layout(location = 8) flat out vec4 round_clip;
layout(location = 9) flat out vec4 round_radii;
layout(location = 10) flat out vec4 turn;
layout(location = 11) flat out vec2 lean;

void main() {
    // Two triangles: corners 0 1 2, 2 1 3.
    int at = gl_VertexIndex < 3 ? gl_VertexIndex : (gl_VertexIndex == 3 ? 2 : (gl_VertexIndex == 4 ? 1 : 3));
    vec2 corner = vec2(float(at & 1), float(at >> 1));
    pixel = mix(in_quad.xy, in_quad.zw, corner);
    color = in_color;
    params = in_params;
    outer = in_outer;
    outer_radii = in_outer_radii;
    inner = in_inner;
    inner_radii = in_inner_radii;
    clip = in_clip;
    round_clip = in_round;
    round_radii = in_round_radii;
#ifdef TURNED
    turn = in_turn;
    lean = in_lean.xy;
#else
    turn = vec4(1.0, 0.0, 0.0, 0.0);
    lean = vec2(0.0);
#endif
    vec2 place = (pixel - push.origin) / push.size;
    // Every backend puts the top of the picture at the top of clip space.
    gl_Position = vec4(place.x * 2.0 - 1.0, 1.0 - place.y * 2.0, 0.0, 1.0);
}
