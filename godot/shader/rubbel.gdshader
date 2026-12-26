shader_type spatial;
render_mode unshaded, shadows_disabled;
// Rubbelschicht: Bild, durchsichtig, wo die Maske schwarz ist
uniform sampler2D bild : source_color, filter_linear_mipmap;
uniform sampler2D maske : filter_linear, repeat_disable;
void fragment() {
	ALBEDO = texture(bild, UV).rgb;
	ALPHA = smoothstep(0.35, 0.65, texture(maske, UV).r);
}
