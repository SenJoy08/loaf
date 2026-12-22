fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "load_workspace",
            "initialize_workspace",
            "save_workspace",
            "export_workspace",
            "island_show", "island_publish", "island_read", "island_action",
        ]),
    ))
    .expect("Tauri build setup failed");
}
