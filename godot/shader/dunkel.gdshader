shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
// Dunkelheit über allem, in die jede Lampe ein weiches Loch schneidet. xy = Ort, z = Halbmesser, w = Stärke
uniform vec4 lampen[4];
uniform vec3 farbe : source_color = vec3(0.043, 0.039, 0.098);
varying vec2 ort;
void vertex() {
	ort = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
}
void fragment() {
	float a = 1.0;
	for (int i = 0; i < 4; i++) {
		float d = distance(ort, lampen[i].xy) / lampen[i].z;
		a *= 1.0 - lampen[i].w * (1.0 - smoothstep(0.72, 1.12, d));
	}
	ALBEDO = farbe;
	ALPHA = a * 0.87;
}
