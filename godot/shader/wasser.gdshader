shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Ruhiges Hafenwasser am Abend: Wellen und Glitzer
uniform vec3 tief : source_color = vec3(0.12, 0.50, 0.66);
uniform vec3 flach : source_color = vec3(0.25, 0.70, 0.80);
uniform float fluss = 0.0;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 q = w.xz + vec2(0.0, TIME * fluss);
	float a = texture(noise_tex, q * vec2(0.07, 0.13) + vec2(TIME * 0.012, TIME * 0.006)).r;
	float b = texture(noise_tex, q * vec2(0.11, 0.2) - vec2(TIME * 0.015, TIME * 0.004)).r;
	vec3 c = mix(tief, flach, smoothstep(0.3, 0.7, a));
	float g = smoothstep(0.60, 0.68, a * 0.5 + b * 0.5);
	ALBEDO = c + g * 0.28;
	ROUGHNESS = 0.25;
	SPECULAR = 0.5;
	EMISSION = c * 0.08;
}
