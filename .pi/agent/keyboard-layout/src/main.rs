//! Writes the id of the current keyboard layout (`com.apple.keylayout.ABC`) on start and each time
//! macOS switches it, one line per event, and runs until killed. Pi's keyboard-layout extension
//! reads these lines.
//!
//! A switch reaches the process as the distributed notification
//! `kTISNotifySelectedKeyboardInputSourceChanged` — the one HIToolbox itself listens to before
//! `TISCopyCurrentKeyboardInputSource` answers the new layout — so between switches the process
//! sleeps in its run loop and uses no CPU. The observer callback only signals a run-loop source:
//! the id is read when the run loop performs that source, after the whole notification has been
//! delivered to every observer, HIToolbox's included, whichever of the two was registered first.
//!
//! The helper lives as long as the process that started it: a thread sleeps in kevent on the
//! parent's exit and ends the helper with it, so a parent that dies without `session_shutdown` —
//! killed, crashed, or `pi-bolt compile`, which runs the factories to bundle them — leaves none
//! behind.

use core_foundation::base::{CFType, TCFType};
use core_foundation::string::{CFString, CFStringRef};
use core_foundation_sys::base::CFTypeRef;
use core_foundation_sys::dictionary::CFDictionaryRef;
use core_foundation_sys::notification_center::{
    CFNotificationCenterAddObserver, CFNotificationCenterGetDistributedCenter, CFNotificationCenterRef,
    CFNotificationSuspensionBehaviorDeliverImmediately,
};
use core_foundation_sys::runloop::{
    CFRunLoopAddSource, CFRunLoopGetMain, CFRunLoopRun, CFRunLoopSourceContext, CFRunLoopSourceCreate,
    CFRunLoopSourceRef, CFRunLoopSourceSignal, CFRunLoopWakeUp, kCFRunLoopDefaultMode,
};
use std::ffi::c_void;
use std::io::{self, Write};
use std::ptr::{null, null_mut};
use std::sync::Mutex;

const QOS_CLASS_USER_INITIATED: u32 = 0x19;

static PREVIOUS: Mutex<Option<String>> = Mutex::new(None);

/// Ends the process once its parent has exited; sleeps in the kernel until then.
fn watch_parent() {
    let parent = unsafe { libc::getppid() };
    let queue = unsafe { libc::kqueue() };
    let event = libc::kevent {
        ident: parent as libc::uintptr_t,
        filter: libc::EVFILT_PROC,
        flags: libc::EV_ADD | libc::EV_ENABLE,
        fflags: libc::NOTE_EXIT,
        data: 0,
        udata: null_mut(),
    };
    let mut fired: libc::kevent = unsafe { std::mem::zeroed() };
    let ready = unsafe {
        libc::kevent(queue, &event, 1, &mut fired, 1, std::ptr::null::<libc::timespec>())
    };
    // ESRCH: no such process — the parent is gone already. Any other failure leaves the helper
    // running unwatched, which is the behaviour it had before.
    if ready == 1 || (ready == -1 && std::io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH)) {
        std::process::exit(0);
    }
}

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    static kTISPropertyInputSourceID: CFStringRef;
    static kTISNotifySelectedKeyboardInputSourceChanged: CFStringRef;
    fn TISCopyCurrentKeyboardInputSource() -> CFTypeRef;
    fn TISGetInputSourceProperty(source: CFTypeRef, property: CFStringRef) -> CFTypeRef;
}

unsafe extern "C" {
    fn pthread_set_qos_class_self_np(qos_class: u32, relative_priority: i32) -> i32;
}

fn current_layout_id() -> Option<String> {
    let source = unsafe { CFType::wrap_under_create_rule(TISCopyCurrentKeyboardInputSource()) };
    let value = unsafe { TISGetInputSourceProperty(source.as_CFTypeRef(), kTISPropertyInputSourceID) };
    if value.is_null() {
        return None;
    }
    Some(unsafe { CFString::wrap_under_get_rule(value.cast()) }.to_string())
}

fn print_line(id: Option<String>) {
    let mut stdout = io::stdout().lock();
    let _ = writeln!(stdout, "{}", id.unwrap_or_default());
    let _ = stdout.flush();
}

/// The observer: `observer` is the run-loop source it signals.
extern "C" fn notified(
    _center: CFNotificationCenterRef,
    observer: *mut c_void,
    _name: CFStringRef,
    _object: *const c_void,
    _user_info: CFDictionaryRef,
) {
    unsafe {
        CFRunLoopSourceSignal(observer.cast::<core_foundation_sys::runloop::__CFRunLoopSource>());
        CFRunLoopWakeUp(CFRunLoopGetMain());
    }
}

/// The run loop, after the notification has been delivered to every observer.
extern "C" fn report(_info: *const c_void) {
    let current = current_layout_id();
    let mut previous = PREVIOUS.lock().unwrap();
    if current != *previous {
        *previous = current.clone();
        drop(previous);
        print_line(current);
    }
}

fn main() {
    unsafe {
        pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED, 0)
    };
    std::thread::spawn(watch_parent);
    let initial = current_layout_id();
    *PREVIOUS.lock().unwrap() = initial.clone();
    print_line(initial);

    let mut context = CFRunLoopSourceContext {
        version: 0,
        info: null_mut(),
        retain: None,
        release: None,
        copyDescription: None,
        equal: None,
        hash: None,
        schedule: None,
        cancel: None,
        perform: report,
    };
    let source: CFRunLoopSourceRef = unsafe {
        CFRunLoopSourceCreate(core_foundation_sys::base::kCFAllocatorDefault, 0, &mut context)
    };
    unsafe {
        CFRunLoopAddSource(CFRunLoopGetMain(), source, kCFRunLoopDefaultMode);
        CFNotificationCenterAddObserver(
            CFNotificationCenterGetDistributedCenter(),
            source.cast(),
            notified,
            kTISNotifySelectedKeyboardInputSourceChanged,
            null(),
            CFNotificationSuspensionBehaviorDeliverImmediately,
        );
        CFRunLoopRun();
    }
}
