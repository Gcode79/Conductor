// Token observation helper for the trusted OS boundary observation probe.
//
// Reads security-relevant properties directly from a process access token via
// advapi32. Nothing here trusts a declared value: every field is what the kernel
// reports for the token handle that was actually opened.
//
// A null return means the observation could not be established. Callers must
// treat null as a refusal, never as a favourable default.

using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Conductor
{
    public static class TokenProbe
    {
        const uint TOKEN_QUERY = 0x0008;
        const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        const int TokenUser = 1;
        const int TokenGroups = 2;
        const int TokenPrivileges = 3;
        const int TokenIntegrityLevel = 25;
        const int TokenIsAppContainer = 29;
        const int TokenAppContainerSid = 31;

        [StructLayout(LayoutKind.Sequential)]
        struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }

        [StructLayout(LayoutKind.Sequential)]
        struct TOKEN_USER { public SID_AND_ATTRIBUTES User; }

        [StructLayout(LayoutKind.Sequential)]
        struct TOKEN_GROUPS { public uint GroupCount; public IntPtr Groups; }

        [StructLayout(LayoutKind.Sequential)]
        struct TOKEN_MANDATORY_LABEL { public SID_AND_ATTRIBUTES Label; }

        [StructLayout(LayoutKind.Sequential)]
        struct LUID { public uint LowPart; public int HighPart; }

        [StructLayout(LayoutKind.Sequential)]
        struct LUID_AND_ATTRIBUTES { public LUID Luid; public uint Attributes; }

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool OpenProcessToken(IntPtr processHandle, uint desiredAccess, out IntPtr tokenHandle);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern IntPtr OpenProcess(uint desiredAccess, bool inheritHandle, uint processId);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool CloseHandle(IntPtr handle);

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool GetTokenInformation(IntPtr tokenHandle, int infoClass, IntPtr info, uint infoLength, out uint returnLength);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool LookupPrivilegeName(string systemName, ref LUID luid, System.Text.StringBuilder name, ref uint nameLength);

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern IntPtr GetSidSubAuthority(IntPtr sid, uint subAuthorityIndex);

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern byte GetSidSubAuthorityCount(IntPtr sid);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "ConvertSidToStringSidW")]
        static extern bool ConvertSidToStringSid(IntPtr sid, out IntPtr stringSid);

        [DllImport("kernel32.dll")]
        static extern IntPtr LocalFree(IntPtr handle);

        static string SidToString(IntPtr sid)
        {
            IntPtr text;
            if (!ConvertSidToStringSid(sid, out text)) return null;
            try { return Marshal.PtrToStringUni(text).TrimEnd('\0'); }
            finally { LocalFree(text); }
        }

        static IntPtr OpenToken(uint processId)
        {
            IntPtr process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
            if (process == IntPtr.Zero) return IntPtr.Zero;
            IntPtr token;
            bool opened = OpenProcessToken(process, TOKEN_QUERY, out token);
            CloseHandle(process);
            return opened ? token : IntPtr.Zero;
        }

        static IntPtr Query(IntPtr token, int infoClass, out uint size)
        {
            size = 0;
            GetTokenInformation(token, infoClass, IntPtr.Zero, 0, out size);
            if (size == 0) return IntPtr.Zero;
            IntPtr buffer = Marshal.AllocHGlobal((int)size);
            uint written;
            if (!GetTokenInformation(token, infoClass, buffer, size, out written))
            {
                Marshal.FreeHGlobal(buffer);
                return IntPtr.Zero;
            }
            return buffer;
        }

        public static string UserSid(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return null;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenUser, out size);
                if (buffer == IntPtr.Zero) return null;
                try
                {
                    TOKEN_USER user = (TOKEN_USER)Marshal.PtrToStructure(buffer, typeof(TOKEN_USER));
                    return SidToString(user.User.Sid);
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }

        public static string[] GroupSids(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return null;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenGroups, out size);
                if (buffer == IntPtr.Zero) return null;
                try
                {
                    // Manual offsets: struct marshalling of TOKEN_GROUPS proved
                    // unreliable here, and the layout is fixed and documented.
                    uint count = (uint)Marshal.ReadInt32(buffer);
                    int stride = Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES));
                    int baseOffset = IntPtr.Size == 8 ? 8 : 4;
                    List<string> list = new List<string>();
                    for (int i = 0; i < count; i++)
                    {
                        IntPtr at = new IntPtr(buffer.ToInt64() + baseOffset + (i * stride));
                        SID_AND_ATTRIBUTES entry = (SID_AND_ATTRIBUTES)Marshal.PtrToStructure(at, typeof(SID_AND_ATTRIBUTES));
                        string sid = SidToString(entry.Sid);
                        if (sid != null) list.Add(sid + ":" + entry.Attributes);
                    }
                    return list.ToArray();
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }

        public static string[] Privileges(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return null;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenPrivileges, out size);
                if (buffer == IntPtr.Zero) return null;
                try
                {
                    uint count = (uint)Marshal.ReadInt32(buffer);
                    List<string> list = new List<string>();
                    int stride = Marshal.SizeOf(typeof(LUID_AND_ATTRIBUTES));
                    for (int i = 0; i < count; i++)
                    {
                        IntPtr at = new IntPtr(buffer.ToInt64() + 4 + (i * stride));
                        LUID_AND_ATTRIBUTES entry = (LUID_AND_ATTRIBUTES)Marshal.PtrToStructure(at, typeof(LUID_AND_ATTRIBUTES));
                        uint length = 256;
                        System.Text.StringBuilder name = new System.Text.StringBuilder(256);
                        LUID luid = entry.Luid;
                        if (LookupPrivilegeName(null, ref luid, name, ref length))
                        {
                            list.Add(name.ToString() + ":" + entry.Attributes);
                        }
                    }
                    return list.ToArray();
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }

        public static string IntegritySid(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return null;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenIntegrityLevel, out size);
                if (buffer == IntPtr.Zero) return null;
                try
                {
                    IntPtr sid = Marshal.ReadIntPtr(buffer, 0);
                    if (sid == IntPtr.Zero) return null;
                    return SidToString(sid);
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }

        public static int IntegrityRid(uint processId)
        {
            // Primary: the integrity SID is present in the token's group list with
            // SE_GROUP_INTEGRITY set. That path is stable across calls, whereas
            // the TokenIntegrityLevel buffer read proved intermittently empty.
            string[] groups = GroupSids(processId);
            if (groups != null)
            {
                foreach (string entry in groups)
                {
                    int colon = entry.IndexOf(':');
                    string sid = colon >= 0 ? entry.Substring(0, colon) : entry;
                    if (!sid.StartsWith("S-1-16-", StringComparison.OrdinalIgnoreCase)) continue;
                    int dash = sid.LastIndexOf('-');
                    if (dash < 0 || dash == sid.Length - 1) continue;
                    int rid;
                    if (int.TryParse(sid.Substring(dash + 1), out rid)) return rid;
                }
            }
            // Fallback: direct token information query.
            string direct = IntegritySid(processId);
            if (direct == null) return -1;
            direct = direct.TrimEnd('\0');
            int last = direct.LastIndexOf('-');
            if (last < 0 || last == direct.Length - 1) return -1;
            int value;
            if (!int.TryParse(direct.Substring(last + 1), out value)) return -1;
            return value;
        }

        public static int IsAppContainer(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return -1;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenIsAppContainer, out size);
                if (buffer == IntPtr.Zero) return -1;
                try { return Marshal.ReadInt32(buffer); }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }

        public static string AppContainerSid(uint processId)
        {
            IntPtr token = OpenToken(processId);
            if (token == IntPtr.Zero) return null;
            try
            {
                uint size;
                IntPtr buffer = Query(token, TokenAppContainerSid, out size);
                if (buffer == IntPtr.Zero) return null;
                try
                {
                    TOKEN_USER user = (TOKEN_USER)Marshal.PtrToStructure(buffer, typeof(TOKEN_USER));
                    return SidToString(user.User.Sid);
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { CloseHandle(token); }
        }
    }
}
