//! Writes the id of the current keyboard layout (`com.apple.keylayout.ABC`) on start and each time
//! macOS switches it, one line per event, and runs until killed. Pi's keyboard-layout extension
//! reads these lines.
//!
//! The layout is asked of Carbon every 2 ms, between runs of the run loop: the run loop is what
//! makes the process see a switch, a plain sleep leaves `TISCopyCurrentKeyboardInputSource` at
//! the layout the process started with.

use core_foundation::base::{CFType, TCFType};
use core_foundation::string::{CFString, CFStringRef};
use core_foundation_sys::base::CFTypeRef;
use std::io::{self, Write};

const QOS_CLASS_USER_INITIATED: u32 = 0x19;

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    static kTISPropertyInputSourceID: CFStringRef;
    static kCFRunLoopDefaultMode: CFStringRef;
    fn TISCopyCurrentKeyboardInputSource() -> CFTypeRef;
    fn TISGetInputSourceProperty(source: CFTypeRef, property: CFStringRef) -> CFTypeRef;
    fn CFRunLoopRunInMode(mode: CFStringRef, seconds: f64, return_after_source_handled: bool) -> i32;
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

fn main() {
    unsafe { pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED, 0) };
    let mut previous = current_layout_id();
    print_line(previous.clone());

    loop {
        unsafe { CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.002, false) };
        let current = current_layout_id();
        if current != previous {
            previous = current;
            print_line(previous.clone());
        }
    }
}
