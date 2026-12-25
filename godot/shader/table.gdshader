shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Spielfläche vom Luft-Hockey: weiße Platte mit Luftlöchern, Linien und den Farben der Teams
uniform vec3 near : source_color = vec3(1.0, 0.5, 0.2);
uniform vec3 away : source_color = vec3(0.2, 0.5, 1.0);
uniform vec2 puck = vec2(0.0);
varying vec3 w;
void vertex() { w = VERTEX; }
float line(float d, float half_, float aa) { return smoothstep(half_ + aa, half_ - aa, abs(d)); }
void fragment() {
	vec2 p = w.xz;
	float aa = max(fwidth(p.y), 0.004);
	vec3 col = mix(vec3(0.95, 0.97, 1.0), vec3(0.88, 0.94, 1.0), texture(noise_tex, p * 0.12).r);
	vec3 side = p.y > 0.0 ? near : away;
	col = mix(col, side, 0.30 * smoothstep(0.6, 3.3, abs(p.y)));
	vec2 g = abs(fract(p * 4.0) - 0.5);
	float hole = smoothstep(0.075 + aa * 4.0, 0.075 - aa * 2.0, length(g));
	col = mix(col, col * 0.62, hole * 0.55);
	vec3 paint = vec3(0.93, 0.28, 0.43);
	col = mix(col, paint, line(p.y, 0.045, aa) * 0.95);
	col = mix(col, vec3(0.22, 0.52, 1.0), line(length(p) - 0.85, 0.035, aa) * 0.9);
	float box_ = length(p - vec2(0.0, sign(p.y) * 3.3)) - 1.15;
	col = mix(col, side * 0.9, line(box_, 0.035, aa) * 0.95);
	col = mix(col, side, step(box_, 0.0) * 0.28);
	ALBEDO = lin(col);
	// Ein Lichtschimmer läuft mit dem Puck mit
	EMISSION = vec3(0.55, 0.8, 1.0) * exp(-dot(p - puck, p - puck) * 5.0) * 0.16;
	ROUGHNESS = 0.28;
	SPECULAR = 0.5;
}
