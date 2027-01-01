import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, CaretDown, Check, Images, Pencil, Trash, User } from '@phosphor-icons/react';
import SelectScreen from './SelectScreen';
import EditSheet from './EditSheet';
import { COUNTRY_CODES, customerPayload, formError, formStart, isTyped, splitCode } from './customerForm';
import { createSaver } from './customerSave';
import { sendPhoto, shrinkPhoto } from './customerPhoto';
import { useConfirm } from '../../components/ConfirmDialog';
import { holdUndoToasts, phoneToast } from '../../components/phoneToast';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { within } from '../../utils/timeLimit';
import { createCustomer, findCustomers } from '../../api';
import art from '../../assets/edit-booking/sheet-customer.webp';

const EMPTY = { name: '', code: '84', phone: '', email: '', note: '' };

// Số có kèm mã quốc gia ("+82 10…") → tách mã sang nút mã, ô chỉ còn số
const takeCode = (form) => {
  const own = splitCode(form.phone);
  return own && own.rest.length >= 6 ? { ...form, code: own.code, phone: own.rest } : form;
};

// Màn "Thêm khách hàng mới" (Figma C1, #56), mở đè lên màn chọn khách; quay lại thì về đúng chỗ đang tìm.
// query = chữ đang tìm, hoặc { name, phone }: điền sẵn vào tên và điện thoại. Lưu xong gọi onSaved(khách vừa tạo,
// hoặc khách sẵn có cùng số nếu người dùng chọn khách đó).
export default function CreateCustomerScreen({ open, query = '', onClose, onSaved, save = createCustomer, find = findCustomers, shrink = shrinkPhoto, savePhoto = sendPhoto }) {
  const [form, setForm] = useState(EMPTY);
  const [codeSheet, setCodeSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const startRef = useRef(EMPTY);
  const savingRef = useRef(false);
  const scrollRef = useRef(null);
  const formRef = useRef(null);
  const saverRef = useRef(null);
  const answerRef = useRef(null);
  const [twin, setTwin] = useState({ open: false, customer: null }); // khay "Số này đã có"
  const confirm = useConfirm();
  // Ảnh chỉ nằm trên máy cho tới khi khách đã lưu xong
  const [photo, setPhoto] = useState(null); // { blob, url }
  const [photoSheet, setPhotoSheet] = useState(false);
  const photoRef = useRef(null);
  const shrinking = useRef(null);
  const cameraRef = useRef(null);
  const libraryRef = useRef(null);
  const keepPhoto = (blob) => {
    if (photoRef.current) URL.revokeObjectURL(photoRef.current.url);
    photoRef.current = blob && { blob, url: URL.createObjectURL(blob) };
    setPhoto(photoRef.current);
  };
  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // chọn lại đúng ảnh đó vẫn nhận
    setPhotoSheet(false);
    if (!file) return;
    const turn = shrink(file).then(
      blob => { if (shrinking.current === turn) keepPhoto(blob); },
      err => { console.error('[Ảnh khách]', err); if (shrinking.current === turn) phoneToast('Không mở được ảnh này, chọn ảnh khác nhé', { toastId: 'new-customer-photo' }); });
    shrinking.current = turn;
  };
  const dropPhoto = () => { setPhotoSheet(false); shrinking.current = null; keepPhoto(null); };

  useLayoutEffect(() => {
    if (!open) return;
    startRef.current = takeCode({ ...EMPTY, ...formStart(query) });
    setForm(startRef.current);
    setCodeSheet(false);
    dropPhoto();
    saverRef.current = createSaver({
      find: (q, signal) => find(q, { signal }),
      create: (data, signal) => save(data, { signal }),
      ask: customer => new Promise(resolve => { answerRef.current = resolve; setTwin({ open: true, customer }); })
    });
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => (open ? holdUndoToasts() : undefined), [open]);

  const set = patch => setForm(f => ({ ...f, ...patch }));
  const field = key => ({ name: key, value: form[key], disabled: saving, autoComplete: 'off', onChange: e => set({ [key]: e.target.value }) });
  const nextOnEnter = key => ({
    enterKeyHint: 'next',
    onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); formRef.current?.elements[key]?.focus(); } }
  });

  const answer = (value) => {
    setTwin(t => ({ ...t, open: false }));
    answerRef.current?.(value);
    answerRef.current = null;
  };

  // Đang lưu thì chờ (tối đa 12 giây, customerSave.js); đã gõ gì thì hỏi trước, như "Lịch mới"
  const back = async () => {
    if (savingRef.current) return;
    document.activeElement?.blur?.();
    if ((photoRef.current || isTyped(startRef.current, takeCode(form))) && !(await confirm({
      message: 'Khách đang nhập chưa được lưu. Bỏ khách này?',
      confirmText: 'Bỏ khách',
      cancelText: 'Tiếp tục nhập',
      danger: true
    }))) return;
    onClose();
  };
  useBackClose(open, back, LEVEL.picker);

  const submit = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    const ready = takeCode(form);
    const wrong = formError(ready);
    if (wrong) {
      // toastId thành id trong trang → phải khác id của form, không thì nút Lưu (form=…) trỏ nhầm vào thông báo
      phoneToast(wrong.text, { toastId: wrong.text });
      formRef.current?.elements[wrong.field]?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await within(4000, () => shrinking.current).catch(() => {}); // bấm Lưu khi ảnh còn đang thu nhỏ
      const { customer, existing, unsure } = await saverRef.current(customerPayload(ready));
      if (unsure) phoneToast('Mạng chậm, chưa rõ đã lưu chưa', { toastId: 'new-customer-slow' });
      if (!customer) return; // ảnh vẫn giữ cho lần bấm sau
      const picture = photoRef.current?.blob;
      onSaved(customer);
      if (!picture) return;
      if (existing) { phoneToast('Khách này đã có sẵn, ảnh mới chưa được lưu', { toastId: 'new-customer-photo' }); return; }
      savePhoto(customer.id, picture).catch((err) => { // khách đã lưu rồi: gửi ảnh ở phía sau, không bắt chờ
        console.error('[Ảnh khách]', err);
        phoneToast(`Đã lưu ${customer.name || 'khách'}, nhưng chưa lưu được ảnh`, { toastId: 'new-customer-photo' });
      });
    } catch (err) {
      console.error('[Thêm khách hàng]', err);
      phoneToast('Không lưu được, vui lòng thử lại', { toastId: 'new-customer-save' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Mã gõ kèm số mà không có trong danh sách → thêm một dòng đang chọn ở đầu
  const codes = COUNTRY_CODES.some(c => c.code === form.code) ? COUNTRY_CODES : [{ name: 'Mã đã nhập', code: form.code }, ...COUNTRY_CODES];

  return (
    <>
      <SelectScreen open={open} art={art} tint="#759bfa" label="Thêm khách hàng mới" head={false} className="cf" onBack={back} scrollRef={scrollRef}
        footer={(
          <div className="ss-foot">
            <button type="submit" form="new-customer" className="ss-btn dark tap tap-light" disabled={saving}>
              {saving ? 'Đang lưu…' : 'Lưu khách mới'}
            </button>
          </div>
        )}>
        <form id="new-customer" ref={formRef} onSubmit={submit} noValidate>
          <div className="cf-head">
            <h2 className="ss-title">Thêm khách hàng mới</h2>
            <div className="cf-av">
              {photo ? <img className="cf-photo" src={photo.url} alt="Ảnh khách" /> : <User size={32} color="currentColor" />}
              <button type="button" className="cf-edit tap" aria-label="Đổi ảnh" disabled={saving}
                onClick={() => { document.activeElement?.blur?.(); setPhotoSheet(true); }}>
                <Pencil size={16} color="currentColor" />
              </button>
            </div>
          </div>
          <div className="cf-fields">
            <label className="cf-f" data-field>
              <span className="cf-l">Họ Tên</span>
              <input className="cf-in" type="text" placeholder="ví dụ: Chị Linda" {...field('name')} {...nextOnEnter('phone')} />
            </label>
            <div className="cf-f" data-field>
              <label className="cf-l" htmlFor="new-customer-phone">Điện thoại</label>
              <div className="cf-ph">
                <button type="button" className="cf-cc tap" disabled={saving} aria-label={`Mã quốc gia +${form.code}`}
                  onClick={() => { document.activeElement?.blur?.(); setCodeSheet(true); }}>
                  <span>+{form.code}</span><CaretDown size={20} color="#000" />
                </button>
                <input id="new-customer-phone" className="cf-in" type="tel" inputMode="tel" placeholder="ví dụ: +84 968683368"
                  {...field('phone')} {...nextOnEnter('email')} onBlur={() => setForm(takeCode)} />
              </div>
            </div>
            <label className="cf-f" data-field>
              <span className="cf-l">Email</span>
              <input className="cf-in" type="email" inputMode="email" autoCapitalize="off" placeholder="email@address.com"
                {...field('email')} {...nextOnEnter('note')} />
            </label>
            <label className="cf-f" data-field>
              <span className="cf-l">Ghi chú</span>
              <textarea className="cf-in" placeholder="ví dụ: thích lực nhẹ tay" {...field('note')} />
            </label>
          </div>
        </form>
      </SelectScreen>

      <EditSheet open={open && twin.open} onClose={() => answer(null)} icon={<User size={24} />}
        title={`Số này đã có: ${twin.customer?.name || 'Khách'}`} subtitle={twin.customer?.phone}
        actions={[{ key: 'use', label: 'Chọn khách này', primary: true }, { key: 'new', label: 'Vẫn tạo mới' }]}
        onAction={answer} />

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} />
      <input ref={libraryRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
      <EditSheet open={open && photoSheet} onClose={() => setPhotoSheet(false)} label="Ảnh khách">
        <div className="eb-qa-grp plain">
          <button type="button" className="eb-qa-row tap" onClick={() => cameraRef.current.click()}>
            <Camera size={20} color="currentColor" /><span>Chụp ảnh</span>
          </button>
          <button type="button" className="eb-qa-row tap" onClick={() => libraryRef.current.click()}>
            <Images size={20} color="currentColor" /><span>Chọn từ thư viện</span>
          </button>
          {photo && (
            <button type="button" className="eb-qa-row tap danger" onClick={dropPhoto}>
              <Trash size={20} color="currentColor" /><span>Xóa ảnh</span>
            </button>
          )}
        </div>
      </EditSheet>

      <EditSheet open={open && codeSheet} onClose={() => setCodeSheet(false)} title="Mã quốc gia">
        <div className="ebs-opts cc-list" role="radiogroup" aria-label="Mã quốc gia">
          {codes.map(c => (
            <button key={c.code} type="button" role="radio" aria-checked={c.code === form.code}
              className={`ebs-opt tap ${c.code === form.code ? 'on' : ''}`}
              onClick={() => { set({ code: c.code }); setCodeSheet(false); }}>
              <span className="ebs-opt-l">{c.name}</span>
              <span className="cc-code">+{c.code}</span>
              <span className="ebs-ck"><Check size={20} color="currentColor" /></span>
            </button>
          ))}
        </div>
      </EditSheet>
    </>
  );
}
