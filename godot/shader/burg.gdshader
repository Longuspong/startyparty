shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Sandburg: ein Gitter, das die Höhen aus einem kleinen Bild nimmt. r = Höhe, g = wie nass
uniform sampler2D hoehe : filter_linear, repeat_disable;
uniform vec2 mass = vec2(6.48, 2.64);
uniform float hoch = 2.0;
uniform vec3 sand : source_color = vec3(0.95, 0.72, 0.41);
varying vec3 w;
varying vec2 u;

float h(vec2 p) {
	return textureLod(hoehe, p, 0.0).r * hoch;
}
vec3 schief(vec2 p) {
	vec2 e = 0.07 / mass;
	return normalize(vec3((h(p - vec2(e.x, 0.0)) - h(p + vec2(e.x, 0.0))) / 0.14, 1.0, (h(p + vec2(0.0, e.y)) - h(p - vec2(0.0, e.y))) / 0.14));
}
void vertex() {
	u = vec2(VERTEX.x / mass.x + 0.5, 0.5 - VERTEX.z / mass.y);
	VERTEX.y += h(u);
	NORMAL = schief(u);
	w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	vec2 k = textureLod(hoehe, u, 0.0).rg;
	// Der Fuß der Burg franst aus, statt wie abgeschnitten aufzuhören
	if (k.r * hoch < 0.02 + 0.05 * texture(noise_tex, w.xz * 1.1).r) {
		discard;
	}
	vec3 n = schief(u);
	float grob = texture(noise_tex, w.xz * 0.35 + w.y * 0.2).r;
	float fein = texture(noise_tex, (w.xz + w.y * vec2(0.7, 1.3)) * 2.6).r;
	vec3 c = sand * (0.86 + 0.16 * grob + 0.2 * (fein - 0.5));
	// Steile Wände dunkler, Kanten oben hell
	c *= mix(0.8, 1.06, smoothstep(0.25, 0.95, n.y));
	c = mix(c, sand * vec3(0.55, 0.5, 0.48), k.g * 0.75);
	NORMAL = normalize((VIEW_MATRIX * MODEL_MATRIX * vec4(n, 0.0)).xyz);
	ALBEDO = c;
	ROUGHNESS = mix(0.95, 0.45, k.g);
	SPECULAR = mix(0.15, 0.4, k.g);
}
