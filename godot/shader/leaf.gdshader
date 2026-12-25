shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
varying vec3 w;
varying vec3 wn;
void vertex() {
	vec3 at = MODEL_MATRIX[3].xyz;
	float s = COLOR.a;
	VERTEX.x += sin(TIME * 1.3 + at.x * 2.0 + VERTEX.y * 1.5) * 0.035 * s * VERTEX.y;
	VERTEX.z += cos(TIME * 1.1 + at.z * 2.0) * 0.02 * s * VERTEX.y;
	w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}
void fragment() {
	vec3 bl = abs(wn);
	bl /= bl.x + bl.y + bl.z;
	float n = texture(noise_tex, w.yz * 1.1).r * bl.x + texture(noise_tex, w.xz * 1.1).r * bl.y + texture(noise_tex, w.xy * 1.1).r * bl.z;
	float n2 = texture(noise_tex, w.yz * 1.1 + 0.37).r * bl.x + texture(noise_tex, w.xz * 1.1 + 0.37).r * bl.y + texture(noise_tex, w.xy * 1.1 + 0.37).r * bl.z;
	float leafy = COLOR.a;
	vec3 nn = normalize(wn + (vec3(n, n2, n * n2 * 2.0) - 0.5) * 0.9 * leafy);
	ALBEDO = lin(COLOR.rgb) * mix(1.0, 0.72 + 0.56 * n, leafy) * cloud(w.xz);
	ROUGHNESS = 0.95;
	SPECULAR = 0.15;
	RIM = 0.12 * leafy;
	RIM_TINT = 0.8;
	NORMAL = normalize((VIEW_MATRIX * vec4(nn, 0.0)).xyz);
}
