shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Partyboden: dunkles Pflaumenblau mit wandernden bunten Lichtflecken
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 q = w.xz * 0.42;
	vec2 id = floor(q);
	float r = fract(sin(dot(id, vec2(12.98, 78.23))) * 43758.5);
	vec2 c = fract(q) - 0.5 + 0.18 * vec2(sin(TIME * 0.4 + r * 20.0), cos(TIME * 0.33 + r * 31.0));
	float d = length(c);
	vec3 hue = 0.5 + 0.5 * cos(6.283 * (r + vec3(0.0, 0.33, 0.67)));
	float on = smoothstep(0.36, 0.05, d) * (0.45 + 0.55 * sin(TIME * 0.8 + r * 40.0));
	vec3 col = mix(vec3(0.20, 0.15, 0.36), vec3(0.27, 0.19, 0.44), texture(noise_tex, w.xz * 0.05).r);
	ALBEDO = lin(col);
	EMISSION = lin(hue) * max(on, 0.0) * 0.22;
	ROUGHNESS = 0.6;
}
