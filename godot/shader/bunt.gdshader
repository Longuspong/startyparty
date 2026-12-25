shader_type spatial;
render_mode diffuse_burley;
#include "ecke.gdshaderinc"
#include "noise.gdshaderinc"
// Teile aus dem Baukasten (bau.gd), deren Farbe oder Leuchten sich im Spiel ändert. Weiß wird ganz eingefärbt
uniform vec3 faerben : source_color = vec3(1.0);
uniform float glimmen = 0.0;
uniform float rough = 0.7;
void fragment() {
	vec3 c = ecke(COLOR.rgb) * faerben;
	ALBEDO = c;
	ROUGHNESS = rough;
	SPECULAR = 0.4;
	RIM = 0.15;
	RIM_TINT = 0.6;
	EMISSION = c * (COLOR.a * 0.4 + glimmen);
}
