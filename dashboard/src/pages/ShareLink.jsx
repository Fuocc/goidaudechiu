import { useState } from 'react';
import { toast } from 'react-toastify';
import { Copy, Check, ArrowSquareOut, ShareNetwork, ChatCircleText, FacebookLogo, MessengerLogo, TiktokLogo, MapPin, Link } from '@phosphor-icons/react';
import '../styles/sharelink.css';

const shareLinks = [
  {
    key: 'booking',
    title: 'Đường dẫn Đặt lịch (Booking Link)',
    description: 'Sao chép đường dẫn đặt lịch dưới đây để gửi cho khách hàng trên Zalo, Facebook, SMS hoặc đính kèm vào các bài viết quảng cáo.',
    url: 'https://goidaudechiu-dev.netlify.app/book',
    type: 'booking',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  },
  {
    key: 'zalo',
    title: 'Zalo URL',
    description: 'Liên kết Zalo chính thức của Ý Ơi Spa để khách hàng nhắn tin và gọi điện hỗ trợ trực tiếp.',
    url: 'https://zalo.me/0968241808',
    type: 'zalo',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  },
  {
    key: 'facebook',
    title: 'Facebook Fanpage URL',
    description: 'Đường dẫn đến trang Fanpage Facebook chính thức của Ý Ơi Spa để khách hàng theo dõi tin tức.',
    url: 'https://www.facebook.com/p/%C3%9D-%C6%A1i-Spa-G%E1%BB%99i-%C4%91%E1%BA%A7u-d%E1%BB%85-ch%E1%BB%8Bu-61573340536773/',
    type: 'facebook',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  },
  {
    key: 'messenger',
    title: 'Messenger Chat URL',
    description: 'Đường dẫn gửi tin nhắn Messenger trực tiếp để trò chuyện cùng tư vấn viên của Ý Ơi Spa.',
    url: 'https://m.me/61573340536773',
    type: 'messenger',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  },
  {
    key: 'tiktok',
    title: 'TikTok URL',
    description: 'Kênh TikTok chính thức của Ý Ơi Spa - nơi chia sẻ các mẹo và video thư giãn gội đầu chăm sóc tóc.',
    url: 'https://www.tiktok.com/@dechiuvocungspa',
    type: 'tiktok',
    theme: {
      bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B'
    }
  },
  {
    key: 'maps_cn1',
    title: 'Google Maps - Chi nhánh 1 URL',
    description: 'Địa chỉ Chi nhánh 1: 62/20 Lê Văn Huân, Phường Tân Bình, TP.HCM.',
    url: 'https://maps.app.goo.gl/CHKBaCVmCtAzKqXu8',
    type: 'maps',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  },
  {
    key: 'maps_cn2',
    title: 'Google Maps - Chi nhánh 2 URL',
    description: 'Địa chỉ Chi nhánh 2: 31/26 Hoàng Hoa Thám, Phường Tân Bình, TP.HCM.',
    url: 'https://maps.app.goo.gl/GhcwqqUKWatqQB1bA',
    type: 'maps',
    theme: { bg: 'rgba(37, 131, 107, 0.1)', color: '#25836B' }
  }
];

// Icon theo loại link (Phosphor, #43). Phosphor không có logo Zalo nên dùng bong bóng chat.
const LINK_ICONS = {
  booking: ShareNetwork,
  zalo: ChatCircleText,
  facebook: FacebookLogo,
  messenger: MessengerLogo,
  tiktok: TiktokLogo,
  maps: MapPin,
};

const getLinkIcon = (type) => {
  const Icon = LINK_ICONS[type] || Link;
  return <Icon size={20} />;
};

function ShareLink() {
  const [copiedKey, setCopiedKey] = useState(null);

  const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success('Đã sao chép liên kết vào bộ nhớ tạm!');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="share-link-container">
      <div className="share-link-header">
        <div>
          <h1 className="share-link-title">
            Bảng Sao Chép Liên Kết
          </h1>
          <p className="share-link-subtitle">
            Danh sách các liên kết tĩnh chính thức của Ý Ơi Spa. Nhấn vào nút để sao chép nhanh và gửi cho khách hàng.
          </p>
        </div>
      </div>

      <div className="share-link-grid">
        {shareLinks.map((item) => (
          <div className="share-link-card" key={item.key}>
            <div className="share-link-card-header">
              <div className="share-link-card-header-left">
                <div className="share-link-icon-wrap" style={{ background: item.theme.bg, color: item.theme.color }}>
                  {getLinkIcon(item.type)}
                </div>
                <h3 className="share-link-card-title">{item.title}</h3>
              </div>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="share-link-open-link"
                onMouseOver={(e) => e.currentTarget.style.color = item.theme.color}
                onMouseOut={(e) => e.currentTarget.style.color = '#878580'}
              >
                Mở link <ArrowSquareOut size={13} />
              </a>
            </div>

            <div className="card-body share-link-card-body">
              <p className="share-link-description">
                {item.description}
              </p>

              <div className="share-link-copy-area">
                <div className="share-link-url-display">
                  <code className="share-link-url-code">
                    {item.url}
                  </code>
                </div>
                <button
                  type="button"
                  className="share-link-copy-btn"
                  onClick={() => copyToClipboard(item.url, item.key)}
                  style={{
                    backgroundColor: copiedKey === item.key ? '#25836B' : item.theme.color
                  }}
                >
                  {copiedKey === item.key ? <Check size={16} /> : <Copy size={16} />}
                  {copiedKey === item.key ? 'Đã chép' : 'Sao chép'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ShareLink;
