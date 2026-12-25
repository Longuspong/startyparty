shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
#include "ecke.gdshaderinc"
// Leuchtender Rand um blaue und rote Felder im Finale
uniform float an = 0.0;
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float s = smoothstep(0.76, 0.84, r) * smoothstep(1.0, 0.94, r);
	ALBEDO = ecke(COLOR.rgb);
	ALPHA = s * an * (0.65 + 0.25 * sin(TIME * 3.2));
}
