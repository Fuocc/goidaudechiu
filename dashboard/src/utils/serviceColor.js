import {
  SERVICE_CATEGORY_COLORS, OTHER_CATEGORY_COLOR, PLACEHOLDER_SERVICE_COLOR, PLACEHOLDER_SERVICE_NAME
} from '../config/business.js';

const norm = v => String(v || '').trim().normalize('NFC').toLocaleLowerCase('vi');
const byCategory = new Map(Object.entries(SERVICE_CATEGORY_COLORS).map(([k, c]) => [norm(k), c]));

// Màu chấm của một dịch vụ: theo nhóm (services.category), không theo services.color
export function serviceColor(service) {
  if (norm(service?.name) === norm(PLACEHOLDER_SERVICE_NAME)) return PLACEHOLDER_SERVICE_COLOR;
  return byCategory.get(norm(service?.category)) || OTHER_CATEGORY_COLOR;
}
