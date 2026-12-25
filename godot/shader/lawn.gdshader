shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Gemähte Wiese: helle und dunkle Streifen, außen herum wilder
uniform float wide = 5.6;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float n = texture(noise_tex, w.xz * 0.10).r;
	float f = texture(noise_tex, w.xz * 1.5).r;
	float aa = fwidth(w.z);
	float s = smoothstep(-aa, aa, sin(w.z * 3.14159 / 1.9));
	vec3 mow = mix(vec3(0.42, 0.74, 0.33), vec3(0.52, 0.82, 0.38), s);
	vec3 wild = mix(vec3(0.27, 0.58, 0.27), vec3(0.38, 0.69, 0.31), smoothstep(0.35, 0.65, n));
	float edge = smoothstep(wide - 0.12, wide + 0.12, abs(w.x) + (n - 0.5) * 0.5);
	vec3 col = mix(mow, wild, edge) * (0.86 + 0.26 * f);
	ALBEDO = lin(col) * cloud(w.xz);
	ROUGHNESS = 1.0;
	SPECULAR = 0.1;
}
