shader_type spatial;
render_mode unshaded, cull_back;
// Rollschuh-Disco: die ganze Tanzfläche in einem Stück. Je Seite ein weiches Bild davon, was ihr gehört (neu) und was ihr
// vorher gehörte (alt). Neues erscheint in einer Welle: x, z = von wo, dritte Zahl = seit wann
#include "ecke.gdshaderinc"
uniform sampler2D neu0 : filter_linear, repeat_disable;
uniform sampler2D neu1 : filter_linear, repeat_disable;
uniform sampler2D neu2 : filter_linear, repeat_disable;
uniform sampler2D neu3 : filter_linear, repeat_disable;
uniform sampler2D alt0 : filter_linear, repeat_disable;
uniform sampler2D alt1 : filter_linear, repeat_disable;
uniform sampler2D alt2 : filter_linear, repeat_disable;
uniform sampler2D alt3 : filter_linear, repeat_disable;
uniform vec3 welle[4];
uniform vec3 farbe[4];
uniform vec2 halb = vec2(6.6, 11.76);
// Wohin die dunkle Kante zeigt (auf dem Bildschirm nach unten)
uniform vec2 kante = vec2(0.0, 0.2);
uniform float zeit = 0.0;
varying vec2 ort;

void vertex() {
	ort = VERTEX.xz;
}
vec4 voll(vec2 p) {
	vec2 u = p / halb * 0.5 + 0.5;
	return vec4(texture(neu0, u).r, texture(neu1, u).r, texture(neu2, u).r, texture(neu3, u).r);
}
vec4 leer(vec2 p) {
	vec2 u = p / halb * 0.5 + 0.5;
	return vec4(texture(alt0, u).r, texture(alt1, u).r, texture(alt2, u).r, texture(alt3, u).r);
}
// Wie weit ist die Welle jeder Seite hier schon vorbei? In Metern
vec4 vorbei(vec2 p) {
	vec4 d = vec4(distance(p, welle[0].xy), distance(p, welle[1].xy), distance(p, welle[2].xy), distance(p, welle[3].xy));
	return (vec4(zeit) - vec4(welle[0].z, welle[1].z, welle[2].z, welle[3].z)) * 16.0 - d;
}
vec3 wem(vec4 m, float top) {
	vec4 e = step(vec4(top), m);
	return (farbe[0] * e.x + farbe[1] * e.y + farbe[2] * e.z + farbe[3] * e.w) / max(1.0, e.x + e.y + e.z + e.w);
}
void fragment() {
	vec4 n = voll(ort);
	vec4 a = leer(ort);
	vec4 v = vorbei(ort);
	vec4 m = mix(min(n, a), n, smoothstep(0.0, 0.25, v));
	float top = max(max(m.x, m.y), max(m.z, m.w));
	float w = max(fwidth(top), 0.02);
	// Boden: eine Schallplatte mit feinen Rillen und zwei wandernden Glanzstreifen
	float r = length(ort);
	float dreh = atan(ort.y, ort.x);
	float glanz = pow(abs(cos(dreh - zeit * 0.12)), 24.0);
	vec3 c = vec3(0.155, 0.125, 0.33) + (0.5 + 0.5 * sin(r * 16.0)) * vec3(0.012, 0.01, 0.022) + glanz * vec3(0.05, 0.045, 0.09);
	// Die Farbe steht wie eine dicke Matte auf dem Boden: nach unten hin sieht man ihre dunkle Seite
	vec4 h = voll(ort - kante);
	h = mix(min(h, leer(ort - kante)), h, smoothstep(0.0, 0.25, v));
	float unter = max(max(h.x, h.y), max(h.z, h.w));
	c = mix(c, wem(h, unter) * 0.42, smoothstep(0.5 - w, 0.5 + w, unter));
	vec3 f = wem(m, top);
	// Breite Lichtstreifen ziehen langsam über die eigene Fläche
	vec3 ink = f * (0.9 + 0.1 * sin(zeit * 1.7 - ort.x * 0.9 - ort.y * 0.7));
	ink = mix(mix(f, vec3(1.0), 0.55), ink, smoothstep(0.72, 0.86, top));
	// Frisch Erobertes blitzt an der Wellenkante auf
	vec4 blitz = max(n - a, 0.0) * smoothstep(0.0, 0.2, v) * (1.0 - smoothstep(0.2, 3.2, v));
	ink = mix(ink, vec3(1.0), 0.85 * max(max(blitz.x, blitz.y), max(blitz.z, blitz.w)));
	c = mix(c, ink, smoothstep(0.5 - w, 0.5 + w, top));
	// Lichtpunkte der Discokugel
	for (int i = 0; i < 5; i++) {
		float q = float(i);
		vec2 e = ort - vec2(sin(zeit * (0.21 + q * 0.03) + q * 2.1) * 6.5, cos(zeit * (0.17 + q * 0.04) + q * 1.3) * 11.5);
		c += vec3(0.13) * smoothstep(1.0, 0.2, dot(e, e) * 1.2);
	}
	ALBEDO = ecke(c);
}
