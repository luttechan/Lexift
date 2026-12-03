use std::{
    fs, io,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
};

const APP_ID: &str = "com.luttetools.lexift.desktop";
const SETTINGS: &str = r"Software\LuteTools\Lexift";
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const HKCU: isize = -2147483647;

#[link(name = "advapi32")]
extern "system" {
    fn RegDeleteTreeW(key: isize, subkey: *const u16) -> i32;
    fn RegDeleteKeyValueW(key: isize, subkey: *const u16, value: *const u16) -> i32;
}

pub fn reset() -> io::Result<()> {
    let executable = std::env::current_exe()?.canonicalize()?;
    if !executable.with_file_name("uninstall.exe").is_file()
        || !executable.with_file_name("engine").join("LexiftEngine.exe").is_file()
    {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "Installed Lexift required"));
    }
    let local = app_folder("LOCALAPPDATA")?;
    let roaming = app_folder("APPDATA")?;
    let mut paths = vec![
        local.join(APP_ID),
        roaming.join(APP_ID),
        roaming.join("LuteTools").join("Lexift"),
        local.join("Lexift").join("lexift.log"),
        local.join("Lexift").join("lexift.log.1"),
        local.join("Lexift").join("lexift.log.2"),
        local.join("Lexift").join("updates"),
    ];
    paths.dedup();
    let stage = move_data(&paths, &executable)?;
    if let Err(error) = clear_settings() {
        for (source, previous) in stage.iter().rev() {
            let _ = fs::rename(previous, source);
        }
        return Err(error);
    }
    for (_, previous) in stage {
        let metadata = fs::symlink_metadata(&previous)?;
        if metadata.is_dir() {
            fs::remove_dir_all(previous)?;
        } else {
            fs::remove_file(previous)?;
        }
    }
    Ok(())
}

fn app_folder(variable: &str) -> io::Result<PathBuf> {
    let path = PathBuf::from(std::env::var_os(variable).ok_or(io::ErrorKind::NotFound)?);
    if !path.is_absolute() || path.parent().is_none() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    check_path(&path)?;
    path.canonicalize()
}

fn check_path(path: &Path) -> io::Result<()> {
    for entry in path.ancestors() {
        match fs::symlink_metadata(entry) {
            Ok(item) if item.file_attributes() & 0x400 != 0 => {
                return Err(io::Error::new(io::ErrorKind::PermissionDenied, "Reparse point in Lexift data path"));
            }
            Ok(_) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

fn move_data(paths: &[PathBuf], executable: &Path) -> io::Result<Vec<(PathBuf, PathBuf)>> {
    let mut plan = Vec::new();
    for path in paths {
        check_path(path)?;
        let source = match path.canonicalize() {
            Ok(source) => source,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        if executable.starts_with(&source) {
            return Err(io::Error::new(io::ErrorKind::PermissionDenied, "Installation contains Lexift data folder"));
        }
        let mut name = source.file_name().ok_or(io::ErrorKind::InvalidInput)?.to_os_string();
        name.push(format!(".clearing-{}", std::process::id()));
        let destination = source.with_file_name(name);
        if destination.try_exists()? {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        plan.push((source, destination));
    }
    for (index, (source, destination)) in plan.iter().enumerate() {
        if let Err(error) = fs::rename(source, destination) {
            for (original, previous) in plan[..index].iter().rev() {
                let _ = fs::rename(previous, original);
            }
            return Err(error);
        }
    }
    Ok(plan)
}

fn clear_settings() -> io::Result<()> {
    let wide = |text: &str| text.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
    let result = unsafe { RegDeleteKeyValueW(HKCU, wide(RUN).as_ptr(), wide("Lexift").as_ptr()) };
    if result != 0 && result != 2 {
        return Err(io::Error::from_raw_os_error(result));
    }
    let result = unsafe { RegDeleteTreeW(HKCU, wide(SETTINGS).as_ptr()) };
    if result != 0 && result != 2 {
        return Err(io::Error::from_raw_os_error(result));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clears_only_named_data_and_refuses_install_directory() {
        let root = std::env::temp_dir().join(format!("lexift-reset-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let data = root.join("settings");
        let install = root.join("installed");
        fs::create_dir(&data).unwrap();
        fs::create_dir(&install).unwrap();
        let unrelated = root.join("keep.txt");
        fs::write(&unrelated, "keep").unwrap();
        let exe = install.canonicalize().unwrap().join("lexift-desktop.exe");
        assert!(move_data(&[data.clone(), install], &exe).is_err());
        assert!(data.exists());
        let paths = move_data(&[data.clone()], &exe).unwrap();
        assert!(!data.exists());
        assert!(paths[0].1.is_dir());
        assert!(unrelated.is_file());
        fs::remove_dir_all(root).unwrap();
    }
}
