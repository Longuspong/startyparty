shader_type spatial;
render_mode diffuse_burley, depth_draw_opaque;
void fragment() {
	ALBEDO = pow(COLOR.rgb, vec3(2.2));
	ALPHA = COLOR.a;
	ROUGHNESS = 0.3;
}
