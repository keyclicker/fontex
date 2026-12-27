# Switch the main display to 1920x1080, or say which modes there are
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class Display {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct Mode {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string device;
        public short spec, driver, size, extra;
        public int fields, x, y, orientation, output;
        public short color, duplex, yres, tt, collate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form;
        public short logPixels;
        public int bits, width, height, flags, frequency;
        public int icmMethod, icmIntent, media, dither, r1, r2, panW, panH;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool EnumDisplaySettingsW(string device, int index, ref Mode mode);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int ChangeDisplaySettingsW(ref Mode mode, int flags);

    public static string Set(int width, int height) {
        var mode = new Mode();
        mode.size = (short)Marshal.SizeOf(typeof(Mode));
        var seen = "";

        for (var i = 0; EnumDisplaySettingsW(null, i, ref mode); i++) {
            seen += mode.width + "x" + mode.height + " ";
            if (mode.width == width && mode.height == height && mode.bits == 32)
                return "set: " + ChangeDisplaySettingsW(ref mode, 0);
        }

        return "no such mode among " + seen;
    }
}
"@
[Display]::Set(1920, 1080)
