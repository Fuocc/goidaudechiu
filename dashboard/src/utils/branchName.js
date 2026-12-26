// Tên chi nhánh ở đầu Home trên điện thoại (Figma 58703:646): chỉ phần sau "CN 1 -". Khay chọn chi nhánh vẫn ghi đủ tên.
export function headerBranchName(name) {
  const full = name || '';
  return full.match(/(?:^|\s)(?:CN|Chi nhánh)\s*\d+\s*[-–—]\s*(\S.*)$/i)?.[1].trim() || full;
}
