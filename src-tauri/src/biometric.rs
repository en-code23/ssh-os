//! Confirm that the device owner is present before SSH OS types a saved password:
//! Touch ID / Face ID (or the Mac password / device passcode) on Apple platforms,
//! Windows Hello (face, fingerprint or PIN) on Windows.
use anyhow::{anyhow, Result};

/// What the user will see: "Touch ID", "Face ID", "Windows Hello", or "password".
pub fn method() -> &'static str {
    imp::method()
}

/// Asks the user to confirm. `Ok(false)` means they cancelled or failed.
pub async fn verify(reason: String, window: Option<isize>) -> Result<bool> {
    // automated tests (debug builds with a test profile): "pass" skips the prompt,
    // "noui" runs the real call but without showing any UI (it then fails right away)
    #[cfg(debug_assertions)]
    if std::env::var("SSHOS_TEST_PROFILE").is_ok() {
        match std::env::var("SSHOS_TEST_BIOMETRIC").as_deref() {
            Ok("pass") => return Ok(true),
            Ok("noui") => imp::NO_UI.store(true, std::sync::atomic::Ordering::Relaxed),
            _ => {}
        }
    }
    tokio::task::spawn_blocking(move || imp::verify(&reason, window))
        .await
        .map_err(|e| anyhow!("{e}"))?
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
mod imp {
    use anyhow::Result;
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSError, NSString};
    use objc2_local_authentication::{LABiometryType, LAContext, LAPolicy};
    pub static NO_UI: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    pub fn method() -> &'static str {
        unsafe {
            let ctx = LAContext::new();
            if ctx.canEvaluatePolicy_error(LAPolicy::DeviceOwnerAuthenticationWithBiometrics).is_err() {
                return "password";
            }
            match ctx.biometryType() {
                LABiometryType::FaceID => "Face ID",
                LABiometryType::TouchID => "Touch ID",
                LABiometryType::OpticID => "Optic ID",
                _ => "password",
            }
        }
    }

    pub fn verify(reason: &str, _window: Option<isize>) -> Result<bool> {
        let (tx, rx) = std::sync::mpsc::channel::<bool>();
        unsafe {
            let ctx = LAContext::new();
            // biometrics with the Mac password / device passcode as fallback
            if let Err(e) = ctx.canEvaluatePolicy_error(LAPolicy::DeviceOwnerAuthentication) {
                anyhow::bail!("{}", e.localizedDescription());
            }
            if NO_UI.load(std::sync::atomic::Ordering::Relaxed) {
                ctx.setInteractionNotAllowed(true);
            }
            let block = RcBlock::new(move |ok: Bool, _err: *mut NSError| {
                let _ = tx.send(ok.as_bool());
            });
            ctx.evaluatePolicy_localizedReason_reply(LAPolicy::DeviceOwnerAuthentication, &NSString::from_str(reason), &block);
            // the reply arrives on a system queue; ctx stays alive until then
            let r = rx.recv().unwrap_or(false);
            drop(ctx);
            Ok(r)
        }
    }
}

#[cfg(windows)]
mod imp {
    use anyhow::{bail, Result};
    use windows::core::{factory, HSTRING};
    use windows::Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows_future::IAsyncOperation;
    pub static NO_UI: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    pub fn method() -> &'static str {
        match UserConsentVerifier::CheckAvailabilityAsync().and_then(|op| op.join()) {
            Ok(a) if a == UserConsentVerifierAvailability::Available => "Windows Hello",
            _ => "password",
        }
    }

    pub fn verify(reason: &str, window: Option<isize>) -> Result<bool> {
        let avail = UserConsentVerifier::CheckAvailabilityAsync()?.join()?;
        if avail != UserConsentVerifierAvailability::Available {
            bail!("Windows Hello is not set up on this PC (Settings → Accounts → Sign-in options).")
        }
        let msg = HSTRING::from(reason);
        let op: IAsyncOperation<UserConsentVerificationResult> = match window {
            // tied to the app window so the prompt shows in front of it
            Some(h) => {
                let interop = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
                unsafe { interop.RequestVerificationForWindowAsync(HWND(h as *mut core::ffi::c_void), &msg)? }
            }
            None => UserConsentVerifier::RequestVerificationAsync(&msg)?,
        };
        Ok(op.join()? == UserConsentVerificationResult::Verified)
    }
}

#[cfg(not(any(target_os = "macos", target_os = "ios", windows)))]
mod imp {
    use anyhow::{bail, Result};
    pub static NO_UI: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    pub fn method() -> &'static str {
        "password"
    }
    pub fn verify(_reason: &str, _window: Option<isize>) -> Result<bool> {
        bail!("Biometric confirmation is not available on this system")
    }
}
