// Schlichtes Spielzeug-Material: Farbe, Rauheit, Metall und ein heller Rand
uniform vec3 tint : source_color = vec3(1.0);
uniform float rough = 0.75;
uniform float metal = 0.0;
uniform float edge = 0.18;
uniform float shine = 0.4;
uniform bool by_corner = false;
void fragment() {
	ALBEDO = tint * (by_corner ? ecke(COLOR.rgb) : vec3(1.0));
	ROUGHNESS = rough;
	METALLIC = metal;
	SPECULAR = shine;
	RIM = edge;
	RIM_TINT = 0.6;
}
