fn main() {
  if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android")
    && std::env::var("CARGO_CFG_TARGET_POINTER_WIDTH").as_deref() == Ok("64")
  {
    // Apply the 16 KB requirements at the cdylib link step for both Tauri and Gradle builds.
    println!("cargo:rustc-link-arg-cdylib=-Wl,-z,max-page-size=16384");
    println!("cargo:rustc-link-arg-cdylib=-Wl,-z,common-page-size=16384");
  }
  tauri_build::build()
}
