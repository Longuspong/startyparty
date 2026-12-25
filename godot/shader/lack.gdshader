shader_type spatial;
render_mode diffuse_burley;
// Glänzender Lack für Würfel: eine Farbe je Ecke
void fragment() {
	vec3 c = pow(COLOR.rgb, vec3(2.2));
	ALBEDO = c;
	ROUGHNESS = 0.28;
	SPECULAR = 0.5;
	RIM = 0.25;
	RIM_TINT = 0.4;
	EMISSION = c * 0.08;
}
