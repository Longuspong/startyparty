// Lichtkegel auf der Bühne: zum Rand und nach unten hin weicher, damit man sieht, was dahinter ist
shader_type spatial;
render_mode unshaded, blend_add, cull_back, depth_draw_never, shadows_disabled, fog_disabled;
uniform float tall = 12.0;
uniform vec3 licht : source_color = vec3(1.0, 0.86, 0.55);
varying float h;
void vertex() {
	h = VERTEX.y / tall + 0.5;
}
void fragment() {
	float mitte = pow(abs(dot(NORMAL, VIEW)), 2.0);
	ALBEDO = licht;
	ALPHA = 0.2 * mitte * smoothstep(0.02, 0.5, h);
}
