// Hinter einer Seite liegt die Szene unscharf und dunkel: Figuren und Namen von dort lenken nicht ab
shader_type canvas_item;
uniform sampler2D bild : hint_screen_texture, filter_linear_mipmap, repeat_disable;
uniform vec4 ton : source_color = vec4(0.1, 0.1, 0.14, 0.62);
void fragment() {
	vec2 q = SCREEN_PIXEL_SIZE * 20.0;
	vec3 c = textureLod(bild, SCREEN_UV, 4.6).rgb * 2.0;
	for (int i = 0; i < 8; i++) {
		float a = float(i) * 0.7854;
		c += textureLod(bild, SCREEN_UV + vec2(cos(a), sin(a)) * q * (i % 2 == 0 ? 1.0 : 1.7), 4.6).rgb;
	}
	COLOR = vec4(mix(c / 10.0, ton.rgb, ton.a), 1.0);
}
