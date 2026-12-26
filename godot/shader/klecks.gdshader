shader_type spatial;
render_mode cull_disabled;
#include "ecke.gdshaderinc"
// Schleuderklecks: ein rundes Raster aus Feldern, das erst beim Zeichnen zu weichen Schlieren wird. Je Kanal die Farbe eines Spielers
uniform sampler2D blatt : filter_linear, repeat_enable;
uniform vec3 tinte[4] : source_color;
uniform float halb = 4.6;
varying vec2 ort;
void vertex() {
	ort = vec2(VERTEX.x, -VERTEX.z) / halb;
}
void fragment() {
	float r = length(ort);
	float w = atan(ort.y, ort.x);
	float a = w / 6.2831853;
	// Fransen: Der Rand der Farbe ist nach außen hin zerlaufen
	float fr = sin(w * 23.0 + sin(r * 9.0) * 1.5) * 0.5 + sin(w * 57.0 + r * 14.0) * 0.35;
	vec4 k = textureLod(blatt, vec2(a + sin(r * 34.0) * 0.0016, clamp(r + fr * 0.013 * smoothstep(0.05, 0.4, r), 0.02, 0.98)), 0.0);
	float all = k.r + k.g + k.b + k.a;
	float top = max(max(k.r, k.g), max(k.b, k.a));
	float on = smoothstep(0.42, 0.54, all);
	vec4 e = k * k * k;
	e *= e;
	e /= max(e.r + e.g + e.b + e.a, 0.000001);
	vec3 ink = tinte[0] * e.r + tinte[1] * e.g + tinte[2] * e.b + tinte[3] * e.a;
	// Feine Schlieren und ein heller Rand, wie frisch gemalt
	ink *= 0.97 + 0.07 * sin(w * 90.0 + fr * 3.0 + r * 22.0);
	ink = mix(ink * 1.22 + 0.03, ink, smoothstep(0.5, 0.92, top));
	ALBEDO = mix(vec3(1.0, 0.956, 0.871), ink, on);
	ROUGHNESS = 0.8;
	SPECULAR = 0.1;
}
