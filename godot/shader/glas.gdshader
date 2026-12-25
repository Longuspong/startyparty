shader_type spatial;
render_mode diffuse_burley, depth_draw_opaque;
#include "ecke.gdshaderinc"
void fragment() {
	ALBEDO = ecke(COLOR.rgb);
	ALPHA = COLOR.a;
	ROUGHNESS = 0.3;
}
