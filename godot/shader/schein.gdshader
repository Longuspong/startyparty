shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
#include "ecke.gdshaderinc"
// Lichtscheine im Finale: Laternen, Kerzen, Glühwürmchen, Sterne, leuchtende Felder. Bewegt sich ganz auf der Grafikkarte.
// INSTANCE_CUSTOM: Größe, Eigenzeit, Art (0 ruhig, 1 Flackern, 2 Glühwürmchen, 3 Stern, 4 Pulsieren), Stärke
uniform float an = 0.0;
uniform bool flach = false;
varying float hell;
varying vec3 farbe;
void vertex() {
	vec4 q = INSTANCE_CUSTOM;
	float ph = q.y * 40.0;
	float art = floor(q.z + 0.5);
	vec3 at = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float k = 1.0;
	if (art == 1.0) {
		k = 0.86 + sin(TIME * 11.0 + ph) * 0.09 + sin(TIME * 17.0 + ph * 2.0) * 0.06;
	} else if (art == 2.0) {
		at += vec3(sin(TIME * 0.6 + ph) * 0.7, sin(TIME * 1.1 + ph * 1.7) * 0.3, cos(TIME * 0.5 + ph * 0.8) * 0.7);
		k = 0.55 + 0.45 * sin(TIME * 2.3 + ph);
	} else if (art == 3.0) {
		k = 0.6 + 0.4 * sin(TIME * 2.1 + ph);
	} else if (art == 4.0) {
		k = 0.72 + 0.28 * sin(TIME * 3.2);
	}
	hell = k * q.w * an;
	farbe = COLOR.rgb;
	if (flach) {
		VERTEX = VERTEX * q.x;
	} else {
		VERTEX = (inverse(MODEL_MATRIX) * vec4(at + (INV_VIEW_MATRIX[0].xyz * VERTEX.x + INV_VIEW_MATRIX[1].xyz * VERTEX.y + INV_VIEW_MATRIX[2].xyz * 0.62) * q.x, 1.0)).xyz;
	}
}
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float s = pow(max(0.0, 1.0 - r), 2.2);
	ALBEDO = ecke(farbe);
	ALPHA = s * hell;
}
