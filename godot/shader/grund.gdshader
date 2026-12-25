shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Boden rund um ein Spielfeld: Wiese, Sand, Schnee oder Nachthimmel, je nach Farben
uniform vec3 dunkel : source_color = vec3(0.4, 0.7, 0.3);
uniform vec3 hell : source_color = vec3(0.6, 0.85, 0.45);
uniform float korn = 0.2;
uniform float sterne = 0.0;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float n = texture(noise_tex, w.xz * 0.055).r;
	float f = texture(noise_tex, w.xz * 1.3).r;
	vec3 c = mix(dunkel, hell, smoothstep(0.32, 0.68, n)) * (1.0 - korn * 0.5 + korn * f);
	ALBEDO = c * (sterne > 0.0 ? 1.0 : mix(1.0, cloud(w.xz), 0.55));
	ROUGHNESS = 0.92;
	SPECULAR = 0.2;
	EMISSION = c * 0.25 * sterne;
}
