shader_type spatial;
render_mode diffuse_burley;
// Figuren: eine Farbe je Ecke, wie auf dem Bildschirm angegeben. Sonst wie toy
void fragment() {
	ALBEDO = pow(COLOR.rgb, vec3(2.2));
	ROUGHNESS = 0.8;
	SPECULAR = 0.4;
	RIM = 0.18;
	RIM_TINT = 0.6;
}
