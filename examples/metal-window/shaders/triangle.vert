#version 450

// A triangle turned about the window's middle, red at the top, then green and
// blue by the clock.
layout(push_constant) uniform Push {
    float angle;
    float aspect;
} push;

layout(location = 0) out vec3 colour;

void main() {
    float turn = push.angle + float(gl_VertexIndex) * 2.0943951;
    gl_Position = vec4(sin(turn) * 0.8 / push.aspect, cos(turn) * 0.8, 0.0, 1.0);
    colour = vec3(gl_VertexIndex == 0, gl_VertexIndex == 1, gl_VertexIndex == 2);
}
