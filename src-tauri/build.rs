fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "load_workspace",
            "initialize_workspace",
            "save_workspace", "read_note_attachment", "open_note_link", "paste_note_files",
            "export_workspace", "backup_workspace",
            "island_show", "island_publish", "island_read", "island_action",
            "capture_open","capture_hide","capture_shortcut","capture_set_shortcut","capture_publish","capture_read","capture_submit","capture_take","capture_finish", "desktop_status","desktop_preferences","desktop_startup","desktop_snooze","desktop_publish","desktop_test","desktop_exit",
        ]),
    ))
    .expect("Tauri build setup failed");
}
