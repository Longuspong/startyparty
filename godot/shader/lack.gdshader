shader_type spatial;
render_mode diffuse_burley;
#include "ecke.gdshaderinc"
// Glänzender Lack für Würfel: eine Farbe je Ecke
void fragment() {
	vec3 c = ecke(COLOR.rgb);
	ALBEDO = c;
	ROUGHNESS = 0.28;
	SPECULAR = 0.5;
	RIM = 0.25;
	RIM_TINT = 0.4;
	EMISSION = c * 0.08;
}
