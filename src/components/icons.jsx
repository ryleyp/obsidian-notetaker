// One line-icon set for the meeting flow: 24px grid, 1.5 stroke, drawn at
// 16px by default, always in the color of the text around it.

function Icon({ className = "h-4 w-4", children, ...props }) {
  return (
    <svg
      className={`flex-shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const UploadIcon = (p) => <Icon {...p}><path d="M12 15V4m0 0l-4 4m4-4l4 4" /><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" /></Icon>;
export const FileIcon = (p) => <Icon {...p}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Icon>;
export const FolderIcon = (p) => <Icon {...p}><path d="M3.5 7.5A1.5 1.5 0 015 6h4l2 2h8a1.5 1.5 0 011.5 1.5v8A1.5 1.5 0 0119 19H5a1.5 1.5 0 01-1.5-1.5z" /></Icon>;
export const VaultIcon = (p) => <Icon {...p}><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M3.5 9h17" /></Icon>;
export const CheckIcon = (p) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const CheckCircleIcon = (p) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></Icon>;
export const AlertIcon = (p) => <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.25v.25" /></Icon>;
export const XIcon = (p) => <Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const PlusIcon = (p) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const MicIcon = (p) => <Icon {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" /></Icon>;
export const SearchIcon = (p) => <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.25-4.25" /></Icon>;
export const ChevronRightIcon = (p) => <Icon {...p}><path d="M9.5 6l6 6-6 6" /></Icon>;
export const ChevronDownIcon = (p) => <Icon {...p}><path d="M6 9.5l6 6 6-6" /></Icon>;
export const ArrowRightIcon = (p) => <Icon {...p}><path d="M5 12h14m-5-5l5 5-5 5" /></Icon>;
export const CopyIcon = (p) => <Icon {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 00-1.5-1.5H6A1.5 1.5 0 004.5 6v8A1.5 1.5 0 006 15.5h2.5" /></Icon>;
export const SaveIcon = (p) => <Icon {...p}><path d="M12 4v10m0 0l-4-4m4 4l4-4" /><path d="M5 17.5V19a1 1 0 001 1h12a1 1 0 001-1v-1.5" /></Icon>;

// A quiet ring spinner; the arc turns, the track stays.
export function Spinner({ className = "h-4 w-4" }) {
  return (
    <svg className={`flex-shrink-0 animate-spin motion-reduce:animate-none ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// A vault path drawn as a breadcrumb: Customers / Acme Aerospace.
export function PathCrumbs({ path, rootLabel = "Vault Root", className = "" }) {
  const parts = String(path || "").split("/").filter(Boolean);
  return (
    <span className={`path-crumb ${className}`} title={parts.length ? parts.join(" / ") : rootLabel}>
      {parts.length ? <FolderIcon className="h-4 w-4 text-gray-500" /> : <VaultIcon className="h-4 w-4 text-gray-500" />}
      <span className="flex min-w-0 items-center gap-1 truncate">
        {parts.length === 0 ? (
          <span className="truncate font-medium">{rootLabel}</span>
        ) : (
          parts.map((part, index) => (
            <span key={`${part}-${index}`} className="flex min-w-0 items-center gap-1">
              {index > 0 && <span className="text-gray-400" aria-hidden="true">/</span>}
              <span className={`truncate ${index === parts.length - 1 ? "font-medium text-gray-900" : "text-gray-600"}`}>{part}</span>
            </span>
          ))
        )}
      </span>
    </span>
  );
}
