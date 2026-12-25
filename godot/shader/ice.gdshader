shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Eis: oben Schnee und blanke Stellen, an den Seiten blau. warn lässt Risse aufleuchten
uniform float warn = 0.0;
varying vec3 w;
varying vec3 n;
void vertex() {
	w = VERTEX;
	n = NORMAL;
}
void fragment() {
	float a = texture(noise_tex, w.xz * 0.11).r;
	float b = texture(noise_tex, w.xz * 0.45 + 0.3).r;
	float up = smoothstep(0.5, 0.8, n.y);
	vec3 bare = mix(vec3(0.62, 0.86, 0.98), vec3(0.76, 0.93, 1.0), b);
	vec3 snow = vec3(0.95, 0.98, 1.0);
	float s = smoothstep(0.42, 0.56, a + (b - 0.5) * 0.25);
	vec3 top = mix(bare, snow, s);
	float crack = smoothstep(0.018, 0.0, abs(texture(noise_tex, w.xz * 0.19 + 0.61).r - 0.5)) * (1.0 - s * 0.7);
	top = mix(top, vec3(0.42, 0.72, 0.92), crack * 0.5);
	float deep = clamp(-w.y * 1.6, 0.0, 1.0);
	vec3 side = mix(vec3(0.60, 0.88, 0.98), vec3(0.16, 0.56, 0.78), deep);
	vec3 col = mix(side, top, up);
	float beat = 0.5 + 0.5 * sin(TIME * 16.0);
	col = mix(col, vec3(1.0, 0.42, 0.38), warn * (0.18 + 0.32 * beat) * up);
	ALBEDO = lin(col);
	EMISSION = lin(side) * (1.0 - up) * 0.25 + vec3(1.0, 0.2, 0.15) * warn * crack * 0.8 * up;
	ROUGHNESS = mix(0.9, mix(0.16, 0.85, s), up);
	SPECULAR = 0.5;
}
