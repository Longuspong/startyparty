shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
// Eine Rakete: erst ein Punkt, der steigt, dann eine Kugel aus Funken. Richtung steht in INSTANCE_CUSTOM
uniform vec3 ort;
uniform float seit = 99.0;
uniform float an = 0.0;
uniform vec3 farbe = vec3(1.0);
varying float hell;
void vertex() {
	vec4 q = INSTANCE_CUSTOM;
	vec3 at;
	float s;
	if (seit < 0.7) {
		float u = seit / 0.7;
		at = ort + vec3(0.0, 3.4 * (1.0 - (1.0 - u) * (1.0 - u)), 0.0);
		hell = q.w > 0.5 ? 0.9 : 0.0;
		s = 0.5;
	} else {
		float u = seit - 0.7;
		vec3 dir = q.xyz * 2.0 - 1.0;
		at = ort + vec3(0.0, 3.4 - 0.45 * u * u, 0.0) + dir * 3.4 * (1.0 - exp(-1.5 * u)) / 1.5;
		hell = clamp(2.2 - u * 1.25, 0.0, 1.0);
		s = 0.55;
	}
	hell *= an;
	VERTEX = at + (INV_VIEW_MATRIX[0].xyz * VERTEX.x + INV_VIEW_MATRIX[1].xyz * VERTEX.y) * s;
}
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	ALBEDO = pow(farbe, vec3(2.2));
	ALPHA = pow(max(0.0, 1.0 - r), 2.0) * hell;
}
