uniform sampler2D noise_tex : repeat_enable, filter_linear_mipmap;
// Farben sind wie auf dem Bildschirm angegeben, gerechnet wird mit linearem Licht
vec3 lin(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(2.2)); }
// Wolkenschatten ziehen langsam über alles hinweg
float cloud(vec2 p) {
	float n = texture(noise_tex, p * 0.018 + vec2(TIME * 0.006, TIME * 0.003)).r;
	return mix(0.80, 1.0, smoothstep(0.36, 0.52, n));
}
