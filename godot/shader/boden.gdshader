shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Boden der Bretter: Farbkarte aus der Web-Version, darüber feine Halme, Sandkörner und ein nasser Rand am Wasser
uniform sampler2D farbe : filter_linear_mipmap, repeat_disable;
uniform float wide = 48.0;
varying vec3 w;
void vertex() { w = VERTEX; }
void fragment() {
	vec3 c = texture(farbe, w.xz / wide + 0.5).rgb;
	float a = texture(noise_tex, w.xz * 0.13).r;
	float f = texture(noise_tex, w.xz * 1.4).r;
	float g = texture(noise_tex, w.xz * 0.55 + 0.37).r;
	float green = clamp((c.g - max(c.r, c.b)) * 6.0, 0.0, 1.0);
	c *= mix(0.95 + 0.10 * f, 0.80 + 0.26 * f + 0.14 * g, green);
	c = mix(c, c * vec3(1.06, 1.05, 0.86), smoothstep(0.52, 0.66, a) * green * 0.7);
	// Am Ufer nasser Sand
	c = mix(c * vec3(0.80, 0.74, 0.68), c, smoothstep(0.02, 0.20, w.y + (g - 0.5) * 0.1));
	ALBEDO = lin(c) * cloud(w.xz);
	ROUGHNESS = 1.0;
	SPECULAR = 0.1;
}
