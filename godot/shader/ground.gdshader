shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
uniform float sea = -0.62;
varying vec3 w;
void vertex() { w = VERTEX; }
void fragment() {
	float n = texture(noise_tex, w.xz * 0.12).r;
	float f = texture(noise_tex, w.xz * 1.6).r;
	vec3 grass = mix(vec3(0.36, 0.67, 0.31), vec3(0.52, 0.80, 0.38), smoothstep(0.3, 0.7, n)) * (0.82 + 0.3 * f);
	vec3 beach = vec3(0.93, 0.82, 0.58) * (0.9 + 0.16 * f);
	vec3 deep = vec3(0.35, 0.66, 0.66);
	float y = w.y + (n - 0.5) * 0.25;
	vec3 col = mix(beach, grass, smoothstep(sea + 0.24, sea + 0.36, y));
	col = mix(deep, col, smoothstep(sea - 0.9, sea + 0.02, w.y));
	ALBEDO = lin(col) * cloud(w.xz);
	ROUGHNESS = 1.0;
	SPECULAR = 0.1;
}
