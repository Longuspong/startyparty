shader_type spatial;
render_mode unshaded, cull_back;
// Rollschuh-Disco: der ganze Tanzboden in einem Stück. Jede Platte leuchtet in der Farbe dessen, dem sie gehört,
// und wechselt sie in einer Welle. blatt: r = Farbe jetzt, g = Farbe davor, b = Linie von (jeweils mal 255). seit: wann die Welle ankommt
#include "ecke.gdshaderinc"
uniform sampler2D blatt : filter_nearest, repeat_disable;
uniform sampler2D seit : filter_nearest, repeat_disable;
uniform vec3 farbe[5];
uniform ivec2 zahl = ivec2(22, 39);
uniform float zeit = 0.0;

ivec4 lies(ivec2 p) {
	return ivec4(texelFetch(blatt, clamp(p, ivec2(0), zahl - 1), 0) * 255.0 + 0.5);
}
int wem(ivec2 p) {
	ivec4 k = lies(p);
	return zeit >= texelFetch(seit, clamp(p, ivec2(0), zahl - 1), 0).r ? k.r : k.g;
}
void fragment() {
	vec2 q = UV * vec2(zahl);
	ivec2 p = ivec2(q);
	vec2 o = fract(q) - 0.5;
	ivec4 k = lies(p);
	float alt = zeit - texelFetch(seit, p, 0).r;
	int ich = alt >= 0.0 ? k.r : k.g;
	float zufall = fract(sin(float(p.x * 37 + p.y * 113)) * 4375.5);
	float karo = float((p.x + p.y) % 2);
	// Runde Platte mit dunkler Fuge
	vec2 d = abs(o) - 0.36;
	float rand = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.08;
	float platte = smoothstep(0.035, -0.02, rand);
	float puls = 0.5 + 0.5 * sin(zeit * 2.4 + zufall * 6.28);
	vec3 c = vec3(0.17, 0.145, 0.36) + karo * 0.035 + puls * puls * 0.05 * vec3(0.8, 0.7, 1.2);
	vec3 fuge = vec3(0.085, 0.07, 0.2);
	if (ich > 0) {
		vec3 f = farbe[ich];
		// Wellen im Takt laufen über den eigenen Boden
		float welle = sin(zeit * 3.2 - float(p.x) * 0.55 - float(p.y) * 0.4);
		c = f * (0.86 + 0.07 * karo + 0.07 * welle);
		fuge = f * 0.6;
		// Heller Rand, wo das eigene Gebiet aufhört
		float kante = 0.0;
		if (o.x > 0.3 && p.x < zahl.x - 1 && wem(p + ivec2(1, 0)) != ich) kante = 1.0;
		if (o.x < -0.3 && p.x > 0 && wem(p - ivec2(1, 0)) != ich) kante = 1.0;
		if (o.y > 0.3 && p.y < zahl.y - 1 && wem(p + ivec2(0, 1)) != ich) kante = 1.0;
		if (o.y < -0.3 && p.y > 0 && wem(p - ivec2(0, 1)) != ich) kante = 1.0;
		c = mix(c, mix(f, vec3(1.0), 0.6), kante);
		fuge = mix(fuge, mix(f, vec3(1.0), 0.6), kante);
	}
	if (alt >= 0.0 && alt < 0.45) {
		float blitz = 1.0 - alt / 0.45;
		c = mix(c, vec3(1.0), blitz * blitz * 0.9);
	}
	if (k.b > 0) {
		// Die Linie: helle Platten in der Farbe dessen, der sie zieht
		vec3 f = farbe[k.b];
		float lauf = 0.5 + 0.5 * sin(zeit * 9.0 + float(p.x + p.y) * 1.3);
		c = mix(f, vec3(1.0), 0.22 + 0.2 * lauf);
		fuge = f * 0.8;
	}
	c = mix(fuge, c, platte);
	// Lichtpunkte der Discokugel wandern über den Boden
	vec2 w = UV * vec2(zahl) * 0.6;
	for (int i = 0; i < 5; i++) {
		float n = float(i);
		vec2 m = vec2(6.6 + sin(zeit * (0.21 + n * 0.03) + n * 2.1) * 7.0, 11.7 + cos(zeit * (0.17 + n * 0.04) + n * 1.3) * 12.0);
		vec2 e = w - m;
		c += vec3(0.16) * smoothstep(1.0, 0.2, dot(e, e) * 1.4);
	}
	ALBEDO = ecke(c);
}
