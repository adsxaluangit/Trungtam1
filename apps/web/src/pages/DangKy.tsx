import { useState, useRef, useEffect } from 'react';
import React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Empty,
  Form,
  Grid,
  Input,
  Modal,
  Radio,
  Result,
  Row,
  Select,
  Space,
  Tag,
  Typography,
  Upload,
} from 'antd';
import {
  CheckCircleOutlined,
  CameraOutlined,
  IdcardOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, checkDuplicateStudent, COLLECTIONS, normalizeStrapiList, uploadFile } from '../api';
import { PROVINCES_LIST, toIso } from '../constants';

const { Title, Text, Paragraph } = Typography;

const boDauTiengViet = (str: string) =>
  (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

export default function DangKy() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [searchParams] = useSearchParams();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [dangGui, setDangGui] = useState(false);
  const [thanhCong, setThanhCong] = useState(false);
  const [thongTinDangKy, setThongTinDangKy] = useState<{ hoTen: string; lop: string; soCccd: string } | null>(null);
  const [existingClassesInfo, setExistingClassesInfo] = useState<string[]>([]);

  // Modal chọn lớp học (chống trượt màn hình trên Mobile & hỗ trợ tìm kiếm Mã lớp)
  const [moChonLopModal, setMoChonLopModal] = useState(false);
  const [tuKhoaLop, setTuKhoaLop] = useState('');
  const selectedClassIds: string[] = Form.useWatch('classIds', form) || [];

  // Ảnh 3x4 và CCCD 2 mặt
  const [anh3x4, setAnh3x4] = useState<string | null>(null);
  const [anhCccdTruoc, setAnhCccdTruoc] = useState<string | null>(null);
  const [anhCccdSau, setAnhCccdSau] = useState<string | null>(null);

  // State camera WebRTC
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Danh sách lớp học
  const { data: danhSachLop, isLoading: dangTaiLop } = useQuery({
    queryKey: ['public-classes'],
    queryFn: async () => {
      const res = await api<any>(
        `/${COLLECTIONS.CLASSES}?populate=*&sort=createdAt:desc&pagination[pageSize]=500&publicationState=preview`,
      );
      return normalizeStrapiList(res);
    },
  });

  const khopTuKhoaLop = (c: any, keyword: string) => {
    if (!keyword || !keyword.trim()) return true;
    const rawKw = keyword.toLowerCase().trim();
    const kwNoAccent = boDauTiengViet(keyword);
    const codeStr = String(c?.code || '').toLowerCase();
    const nameStr = String(c?.name || '').toLowerCase();
    return (
      codeStr.includes(rawKw) ||
      nameStr.includes(rawKw) ||
      boDauTiengViet(c?.code || '').includes(kwNoAccent) ||
      boDauTiengViet(c?.name || '').includes(kwNoAccent)
    );
  };

  const danhSachLopLoc = (danhSachLop || []).filter((c: any) => khopTuKhoaLop(c, tuKhoaLop));

  const toggleChonLop = (classVal: string) => {
    const current: string[] = form.getFieldValue('classIds') || [];
    const exists = current.some((id) => String(id) === String(classVal));
    const next = exists
      ? current.filter((id) => String(id) !== String(classVal))
      : [...current, classVal];
    form.setFieldsValue({ classIds: next });
    form.validateFields(['classIds']).catch(() => {});
  };

  // Chuyển file sang Base64
  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });

  const xuLyUpload = async (file: File, loai: '3x4' | 'cccd_truoc' | 'cccd_sau') => {
    try {
      const base64 = await fileToBase64(file);
      if (loai === '3x4') setAnh3x4(base64);
      else if (loai === 'cccd_truoc') setAnhCccdTruoc(base64);
      else setAnhCccdSau(base64);
      message.success('Đã chọn ảnh thành công');
    } catch {
      message.error('Không thể đọc file ảnh');
    }
    return false; // Chặn antd tự upload
  };

  // Auto-fill form khi nhập CCCD đã tồn tại (hoặc mở từ ?cccd=...)
  const traCuuVaDienThongTinTheoCCCD = async (rawIdNumber: string) => {
    const idNumber = (rawIdNumber || '').trim();
    if (!idNumber || idNumber.length < 9) return;
    try {
      const res = await fetch(`/api/students/lookup-by-cccd?id_number=${encodeURIComponent(idNumber)}`);
      const data = await res.json();
      if (data.data?.length > 0) {
        const s = data.data[0];
        const attrs = s.attributes || s;
        form.setFieldsValue({
          idNumber,
          fullName: attrs.full_name || undefined,
          dob: attrs.dob ? dayjs(attrs.dob) : undefined,
          pob: attrs.pob || undefined,
          ethnicity: attrs.ethnicity || 'Kinh',
          nationality: attrs.nationality || 'Việt Nam',
          address: attrs.address || undefined,
          phone: attrs.phone || undefined,
          company: attrs.company || undefined,
          gender: attrs.gender || 'Nam',
        });
        if (attrs.photo) {
          setAnh3x4(attrs.photo);
        }
        const docs = Array.isArray(attrs.documents) ? attrs.documents : [];
        const frontDoc = docs.find((d: any) => String(d.name || '').toLowerCase().includes('trước'));
        const backDoc = docs.find((d: any) => String(d.name || '').toLowerCase().includes('sau'));
        if (frontDoc?.url) setAnhCccdTruoc(frontDoc.url);
        if (backDoc?.url) setAnhCccdSau(backDoc.url);
        if (Array.isArray(attrs.existing_classes)) {
          setExistingClassesInfo(attrs.existing_classes);
        }
        message.info('Đã tìm thấy thông tin học viên đã học tại trường và tự động điền đầy đủ vào phiếu!');
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    const cccdParam = searchParams.get('cccd')?.trim();
    if (cccdParam && cccdParam.length >= 9) {
      form.setFieldValue('idNumber', cccdParam);
      traCuuVaDienThongTinTheoCCCD(cccdParam);
    }
  }, [searchParams]);

  const onCCCDBlur = async (e: React.FocusEvent<HTMLInputElement>) => {
    const idNumber = e.target.value?.trim();
    if (!idNumber || idNumber.length < 9) return;
    await traCuuVaDienThongTinTheoCCCD(idNumber);
  };

  const onFinish = async (values: any) => {
    const cccd = (values.idNumber || '').trim();
    if (cccd.length !== 12) {
      message.error('Số CCCD/CMND phải đúng 12 chữ số!');
      return;
    }

    if (!values.classIds || values.classIds.length === 0) {
      message.error('Vui lòng chọn ít nhất 1 lớp học!');
      return;
    }

    setDangGui(true);
    try {
      // 1. Kiểm tra trùng lặp cho từng lớp được chọn
      for (const classDocId of values.classIds) {
        const cls = danhSachLop?.find((c: any) => c.documentId === classDocId || c.id === classDocId);
        const dup = await checkDuplicateStudent(cccd, classDocId);
        if (dup.exists) {
          message.error(`Học viên với CCCD ${cccd} đã đăng ký lớp "${cls?.name || classDocId}" rồi!`);
          setDangGui(false);
          return;
        }
      }

      // 2. Upload file nếu là ảnh mới (base64), giữ nguyên nếu đã là URL từ hồ sơ cũ
      let photoUrl: string | null = null;
      if (anh3x4) {
        if (anh3x4.startsWith('data:')) {
          const up = await uploadFile(anh3x4, `avatar_${cccd}_${Date.now()}.jpg`);
          if (up && up.length > 0) photoUrl = up[0].url;
        } else {
          photoUrl = anh3x4;
        }
      }

      let cccdTruocUrl: string | null = null;
      if (anhCccdTruoc) {
        if (anhCccdTruoc.startsWith('data:')) {
          const up = await uploadFile(anhCccdTruoc, `cccd_truoc_${cccd}_${Date.now()}.jpg`);
          if (up && up.length > 0) cccdTruocUrl = up[0].url;
        } else {
          cccdTruocUrl = anhCccdTruoc;
        }
      }

      let cccdSauUrl: string | null = null;
      if (anhCccdSau) {
        if (anhCccdSau.startsWith('data:')) {
          const up = await uploadFile(anhCccdSau, `cccd_sau_${cccd}_${Date.now()}.jpg`);
          if (up && up.length > 0) cccdSauUrl = up[0].url;
        } else {
          cccdSauUrl = anhCccdSau;
        }
      }

      const nameParts = values.fullName.trim().split(/\s+/);
      const firstName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : values.fullName;
      const lastName = nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : '';
      const dobIso = values.dob ? toIso(values.dob) : null;

      const tenCacLop: string[] = [];

      // 3. Tạo record student cho mỗi lớp
      for (const classDocId of values.classIds) {
        const cls = danhSachLop?.find(
          (c: any) =>
            String(c.documentId) === String(classDocId) ||
            String(c.id) === String(classDocId) ||
            String(c.strapiId) === String(classDocId),
        );
        if (cls?.name) tenCacLop.push(cls.name);
        const classNumericId = cls?.strapiId
          ? Number(cls.strapiId)
          : !isNaN(Number(classDocId)) && Number(classDocId) > 0
            ? Number(classDocId)
            : null;

        const payload: any = {
          student_code: cccd,
          id_number: cccd,
          card_number: cccd,
          full_name: values.fullName.toUpperCase().trim(),
          first_name: firstName.toUpperCase().trim(),
          last_name: lastName.toUpperCase().trim(),
          dob: dobIso,
          pob: values.pob || '',
          gender: values.gender || 'Nam',
          ethnicity: values.ethnicity || 'Kinh',
          nationality: values.nationality || 'Việt Nam',
          phone: values.phone || '',
          address: values.address || '',
          company: values.company || '',
          notes: values.notes || '',
          photo: photoUrl,
          class_code: cls?.code || '',
          class_name: cls?.name || '',
          group: cls?.name || '',
          is_approved: false,
          publishedAt: new Date().toISOString(),
        };
        if (classNumericId) {
          payload.school_class = classNumericId;
        }

        const res = await api<any>(`/${COLLECTIONS.STUDENTS}`, {
          method: 'POST',
          body: { data: payload },
        });

        const studentNumericId = res?.data?.id || res?.data?.strapiId;

        // Lưu tài liệu CCCD
        if (cccdTruocUrl) {
          await api('/student-documents/replace-or-create', {
            method: 'POST',
            body: {
              name: 'CCCD Mặt trước',
              type: 'image/jpeg',
              url: cccdTruocUrl,
              date: new Date().toLocaleDateString('vi-VN'),
              student: studentNumericId ? Number(studentNumericId) : undefined,
              id_number: cccd,
            },
          }).catch(() => {});
        }

        if (cccdSauUrl) {
          await api('/student-documents/replace-or-create', {
            method: 'POST',
            body: {
              name: 'CCCD Mặt sau',
              type: 'image/jpeg',
              url: cccdSauUrl,
              date: new Date().toLocaleDateString('vi-VN'),
              student: studentNumericId ? Number(studentNumericId) : undefined,
              id_number: cccd,
            },
          }).catch(() => {});
        }
      }

      setThongTinDangKy({
        hoTen: values.fullName.toUpperCase().trim(),
        lop: tenCacLop.join(', '),
        soCccd: cccd,
      });
      setThanhCong(true);
      message.success('Đăng ký khóa học thành công!');
    } catch (err: any) {
      console.error(err);
      message.error(err.message || 'Có lỗi xảy ra khi gửi đăng ký.');
    } finally {
      setDangGui(false);
    }
  };

  const dangKyMoi = () => {
    form.resetFields();
    setAnh3x4(null);
    setAnhCccdTruoc(null);
    setAnhCccdSau(null);
    setExistingClassesInfo([]);
    setThanhCong(false);
  };

  // ── Camera WebRTC ─────────────────────────────────────────────────────────
  const moCamera = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost') {
        message.info('Đang chuyển sang kết nối bảo mật HTTPS để sử dụng Camera...');
        setTimeout(() => {
          window.location.href = `https://${window.location.hostname}${window.location.pathname}${window.location.search}`;
        }, 600);
        return;
      }
      message.error('Trình duyệt không hỗ trợ Camera. Vui lòng truy cập qua https:// để bật Camera.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      });
      setIsCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 80);
    } catch {
      message.error('Không thể truy cập camera');
      setIsCameraOpen(false);
    }
  };

  const chupAnh = () => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = 900;
    canvas.height = 1200;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const ratio = 3 / 4;
    let sX = 0, sY = 0, sW = vw, sH = vh;
    if (vw / vh > ratio) { sW = vh * ratio; sX = (vw - sW) / 2; }
    else { sH = vw / ratio; sY = (vh - sH) / 2; }
    ctx.drawImage(video, sX, sY, sW, sH, 0, 0, 900, 1200);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setAnh3x4(dataUrl);
    dongCamera();
  };

  const dongCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsCameraOpen(false);
  };

  if (thanhCong) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#f0f2f5',
          display: 'grid',
          placeItems: 'center',
          padding: isMobile ? 12 : 24,
        }}
      >
        <Card
          style={{ maxWidth: 640, width: '100%', borderRadius: 16, boxShadow: '0 8px 30px rgba(0,0,0,0.08)' }}
          styles={{ body: { padding: isMobile ? '20px 14px' : '24px 32px' } }}
        >
          <Result
            status="success"
            title="Đăng ký học viên thành công!"
            subTitle={
              <div>
                <Paragraph style={{ margin: 0, fontSize: 15 }}>
                  Hồ sơ của học viên <b>{thongTinDangKy?.hoTen}</b> (CCCD: {thongTinDangKy?.soCccd}) đã được tiếp nhận cho lớp:
                </Paragraph>
                <Paragraph style={{ color: '#1677ff', fontWeight: 600, fontSize: 16, marginTop: 4 }}>
                  {thongTinDangKy?.lop}
                </Paragraph>
                <Text type="secondary">
                  Nhà trường sẽ liên hệ xác nhận thông tin và duyệt hồ sơ trước ngày khai giảng.
                </Text>
              </div>
            }
            extra={
              <div
                style={{
                  display: 'flex',
                  flexDirection: isMobile ? 'column' : 'row',
                  gap: 10,
                  justifyContent: 'center',
                }}
              >
                <Button type="primary" key="them" icon={<PlusOutlined />} onClick={dangKyMoi} block={isMobile} size="large">
                  Đăng ký thêm khóa học / học viên khác
                </Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f0f2f5', padding: isMobile ? '12px 8px' : '32px 16px' }}>
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <Card
          style={{
            borderRadius: isMobile ? 12 : 16,
            boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
            overflow: 'hidden',
          }}
          styles={{ body: { padding: isMobile ? '20px 14px' : '32px 40px' } }}
        >
          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: isMobile ? 20 : 32 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
              <div
                style={{
                  width: isMobile ? 48 : 56,
                  height: isMobile ? 48 : 56,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #1677ff, #0958d9)',
                  display: 'grid',
                  placeItems: 'center',
                  padding: 7,
                  boxShadow: '0 6px 16px rgba(22, 119, 255, 0.28)',
                }}
              >
                <img
                  src="/logo.png"
                  alt="Logo PTNL"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            </div>
            <Title level={isMobile ? 4 : 2} style={{ margin: '0 0 8px', color: '#0f1f3d' }}>
              Phiếu Đăng Ký Khóa Đào Tạo
            </Title>
            <Paragraph type="secondary" style={{ fontSize: isMobile ? 13 : 14, marginBottom: 0 }}>
              Học viên vui lòng điền đầy đủ và chính xác các thông tin bên dưới để hoàn tất đăng ký.
            </Paragraph>
          </div>

          <Form
            form={form}
            layout="vertical"
            size="large"
            onFinish={onFinish}
            initialValues={{
              gender: 'Nam',
              ethnicity: 'Kinh',
              nationality: 'Việt Nam',
            }}
          >
            {/* 1. Thông tin cá nhân */}
            <Title level={5} style={{ color: '#1677ff', borderBottom: '1px solid #f0f0f0', paddingBottom: 8 }}>
              1. Thông tin cá nhân
            </Title>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="idNumber"
                  label="Số CCCD / CMND:"
                  rules={[
                    { required: true, message: 'Vui lòng nhập số CCCD' },
                    { pattern: /^\d{12}$/, message: 'Số CCCD phải gồm đúng 12 chữ số' },
                  ]}
                >
                  <Input placeholder="12 chữ số trên căn cước công dân" maxLength={12} onBlur={onCCCDBlur} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="fullName"
                  label="Họ và tên:"
                  rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
                >
                  <Input placeholder="VÍ DỤ: NGUYỄN VĂN AN" style={{ textTransform: 'uppercase' }} />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  name="dob"
                  label="Ngày sinh:"
                  rules={[
                    { required: true, message: 'Vui lòng chọn ngày sinh' },
                    {
                      validator: (_, value) => {
                        if (!value) return Promise.resolve();
                        const age = dayjs().diff(dayjs(value), 'year');
                        if (age < 16) return Promise.reject('Học viên phải đủ 16 tuổi');
                        return Promise.resolve();
                      },
                    },
                  ]}
                >
                  <DatePicker
                    format="DD/MM/YYYY"
                    placeholder="DD/MM/YYYY"
                    style={{ width: '100%' }}
                    disabledDate={(d) => d && d > dayjs().subtract(15, 'year')}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  name="gender"
                  label="Giới tính:"
                  rules={[{ required: true, message: 'Chọn giới tính' }]}
                >
                  <Radio.Group>
                    <Radio value="Nam">Nam</Radio>
                    <Radio value="Nữ">Nữ</Radio>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  name="pob"
                  label="Nơi sinh (Tỉnh / Thành):"
                  rules={[{ required: true, message: 'Chọn nơi sinh' }]}
                >
                  <Select
                    showSearch
                    placeholder="Chọn tỉnh/thành"
                    options={PROVINCES_LIST.map((p) => ({ value: p, label: p }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item name="ethnicity" label="Dân tộc:">
                  <Input placeholder="Kinh, Tày, Nùng..." />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="nationality" label="Quốc tịch:">
                  <Input placeholder="Việt Nam" />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  name="phone"
                  label="Số điện thoại liên hệ:"
                  rules={[{ required: true, message: 'Vui lòng nhập số điện thoại' }]}
                >
                  <Input placeholder="09xxxxxxx" />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="address"
                  label="Địa chỉ thường trú:"
                  rules={[{ required: true, message: 'Vui lòng nhập địa chỉ thường trú' }]}
                >
                  <Input placeholder="Số nhà, đường, xã/phường, quận/huyện, tỉnh/thành" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="company" label="Cơ quan / Đơn vị công tác (Nếu có):">
                  <Input placeholder="Tên công ty, cơ quan đang làm việc" />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item name="notes" label="Ghi chú thêm:">
              <Input.TextArea rows={2} placeholder="Yêu cầu đặc biệt hoặc thông tin bổ sung..." />
            </Form.Item>

            {/* 2. Chọn lớp học */}
            <Title level={5} style={{ color: '#1677ff', borderBottom: '1px solid #f0f0f0', paddingBottom: 8, marginTop: 24 }}>
              2. Lớp học đăng ký
            </Title>
            {existingClassesInfo.length > 0 && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message={<b>Các lớp học viên đã học / đã đăng ký tại trường ({existingClassesInfo.length} lớp):</b>}
                description={
                  <Space size={[6, 6]} wrap style={{ marginTop: 4 }}>
                    {existingClassesInfo.map((clsLabel, idx) => (
                      <Tag key={idx} color="blue" style={{ margin: 0 }}>
                        {clsLabel}
                      </Tag>
                    ))}
                  </Space>
                }
              />
            )}
            <Form.Item
              name="classIds"
              label="Chọn lớp học (Có thể chọn nhiều lớp - Tìm theo Mã lớp hoặc Tên lớp):"
              rules={[{ required: true, message: 'Vui lòng chọn ít nhất 1 lớp học!' }]}
            >
              {isMobile ? (
                <Select
                  mode="multiple"
                  style={{ display: 'none' }}
                  options={danhSachLop?.map((c: any) => ({
                    value: c.documentId || c.id,
                    label: `${c.code ? `[${c.code}] ` : ''}${c.name}`,
                  }))}
                />
              ) : (
                <Select
                  mode="multiple"
                  showSearch
                  placeholder="Gõ Mã lớp học hoặc Tên lớp học để tìm kiếm và chọn..."
                  loading={dangTaiLop}
                  allowClear
                  popupMatchSelectWidth={false}
                  getPopupContainer={(trigger) => trigger.parentElement || document.body}
                  filterOption={(input, option: any) =>
                    khopTuKhoaLop({ code: option?.code, name: option?.name || option?.label }, input)
                  }
                  options={danhSachLop?.map((c: any) => ({
                    value: c.documentId || c.id,
                    label: `${c.code ? `[${c.code}] ` : ''}${c.name}`,
                    code: c.code || '',
                    name: c.name || '',
                  }))}
                  optionRender={(oriOption) => {
                    const data = oriOption.data as any;
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'normal', padding: '2px 0' }}>
                        {data.code && (
                          <Tag color="blue" style={{ margin: 0, fontWeight: 600 }}>
                            {data.code}
                          </Tag>
                        )}
                        <span>{data.name}</span>
                      </div>
                    );
                  }}
                />
              )}
            </Form.Item>

            {isMobile && (
              <div style={{ marginTop: -12, marginBottom: 20 }}>
                <div
                  onClick={() => setMoChonLopModal(true)}
                  style={{
                    minHeight: 48,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: selectedClassIds.length > 0 ? '1.5px solid #1677ff' : '1px solid #d9d9d9',
                    background: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {selectedClassIds.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#8c8c8c' }}>
                      <span style={{ fontSize: 14 }}>Chạm vào đây để tìm Mã lớp / Tên lớp và chọn...</span>
                      <SearchOutlined style={{ color: '#1677ff', fontSize: 16 }} />
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {selectedClassIds.map((id) => {
                          const cls = danhSachLop?.find(
                            (c: any) => String(c.documentId || c.id) === String(id),
                          );
                          return (
                            <Tag
                              key={id}
                              color="blue"
                              closable
                              onClose={(e) => {
                                e.stopPropagation();
                                toggleChonLop(id);
                              }}
                              style={{
                                margin: 0,
                                padding: '4px 8px',
                                fontSize: 13,
                                whiteSpace: 'normal',
                                height: 'auto',
                                lineHeight: 1.4,
                              }}
                            >
                              {cls ? `${cls.code ? `[${cls.code}] ` : ''}${cls.name}` : id}
                            </Tag>
                          );
                        })}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderTop: '1px dashed #e5e7eb',
                          paddingTop: 6,
                          fontSize: 13,
                          color: '#1677ff',
                          fontWeight: 500,
                        }}
                      >
                        <span>Đã chọn {selectedClassIds.length} lớp học</span>
                        <span>+ Chạm để chọn thêm / Bỏ chọn</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* 3. Tải lên hình ảnh hồ sơ */}
            <Title level={5} style={{ color: '#1677ff', borderBottom: '1px solid #f0f0f0', paddingBottom: 8, marginTop: 24 }}>
              3. Giấy tờ đính kèm
            </Title>
            <Row gutter={16}>
              <Col xs={24} md={8} style={{ display: 'none' }}>
                <Card size="small" title="Ảnh 3x4 (Nền xanh/trắng)" style={{ textAlign: 'center', marginBottom: 16 }}>
                  {anh3x4 && (
                    <div style={{ marginBottom: 8 }}>
                      <img
                        src={anh3x4}
                        alt="3x4"
                        style={{ width: 100, height: 133, objectFit: 'cover', borderRadius: 6, border: '1px solid #ddd' }}
                      />
                    </div>
                  )}
                  <Space direction="vertical" size={6}>
                    <Button size="small" type="primary" ghost icon={<CameraOutlined />} onClick={moCamera}>
                      Chụp ảnh 3x4
                    </Button>
                    <Upload
                      showUploadList={false}
                      beforeUpload={(f) => xuLyUpload(f, '3x4')}
                      accept="image/*"
                    >
                      <Button size="small" icon={<PictureOutlined />}>Tải ảnh 3x4</Button>
                    </Upload>
                    {anh3x4 && (
                      <Button size="small" danger onClick={() => setAnh3x4(null)}>
                        Xóa ảnh
                      </Button>
                    )}
                  </Space>
                </Card>
              </Col>

              <Col xs={24} md={12}>
                <Card size="small" title="CCCD Mặt trước" style={{ textAlign: 'center', marginBottom: 16 }}>
                  {anhCccdTruoc ? (
                    <div>
                      <img
                        src={anhCccdTruoc}
                        alt="CCCD Trước"
                        style={{ width: '100%', maxHeight: 110, objectFit: 'cover', borderRadius: 6, border: '1px solid #ddd' }}
                      />
                      <div style={{ marginTop: 8 }}>
                        <Button size="small" danger onClick={() => setAnhCccdTruoc(null)}>
                          Xóa ảnh
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Upload
                      showUploadList={false}
                      beforeUpload={(f) => xuLyUpload(f, 'cccd_truoc')}
                      accept="image/*"
                    >
                      <Button icon={<IdcardOutlined />}>Tải mặt trước</Button>
                    </Upload>
                  )}
                </Card>
              </Col>

              <Col xs={24} md={12}>
                <Card size="small" title="CCCD Mặt sau" style={{ textAlign: 'center', marginBottom: 16 }}>
                  {anhCccdSau ? (
                    <div>
                      <img
                        src={anhCccdSau}
                        alt="CCCD Sau"
                        style={{ width: '100%', maxHeight: 110, objectFit: 'cover', borderRadius: 6, border: '1px solid #ddd' }}
                      />
                      <div style={{ marginTop: 8 }}>
                        <Button size="small" danger onClick={() => setAnhCccdSau(null)}>
                          Xóa ảnh
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Upload
                      showUploadList={false}
                      beforeUpload={(f) => xuLyUpload(f, 'cccd_sau')}
                      accept="image/*"
                    >
                      <Button icon={<IdcardOutlined />}>Tải mặt sau</Button>
                    </Upload>
                  )}
                </Card>
              </Col>
            </Row>

            {/* Nút gửi */}
            <div
              style={{
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row-reverse',
                gap: 12,
                justifyContent: isMobile ? 'stretch' : 'flex-start',
                marginTop: 24,
              }}
            >
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                loading={dangGui}
                icon={<CheckCircleOutlined />}
                block={isMobile}
                style={{ fontWeight: 600 }}
              >
                Gửi Phiếu Đăng Ký
              </Button>
              <Button
                size="large"
                icon={<ReloadOutlined />}
                onClick={dangKyMoi}
                block={isMobile}
              >
                Nhập lại phiếu
              </Button>
            </div>
          </Form>
        </Card>
      </div>

      {/* Modal Chọn lớp học trên Mobile (cố định màn hình, không bị trượt khi cuộn) */}
      <Modal
        title={
          <Space>
            <UnorderedListOutlined style={{ color: '#1677ff' }} />
            <span>Chọn lớp học đăng ký ({selectedClassIds.length} lớp)</span>
          </Space>
        }
        open={moChonLopModal}
        onCancel={() => setMoChonLopModal(false)}
        width={isMobile ? '96%' : 620}
        centered
        styles={{
          body: { padding: '12px 0 4px 0' },
        }}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Button
              disabled={selectedClassIds.length === 0}
              onClick={() => {
                form.setFieldsValue({ classIds: [] });
              }}
            >
              Bỏ chọn hết
            </Button>
            <Button
              type="primary"
              size="large"
              style={{ flex: 1, fontWeight: 600 }}
              onClick={() => setMoChonLopModal(false)}
            >
              Xác nhận chọn ({selectedClassIds.length} lớp)
            </Button>
          </div>
        }
      >
        <div style={{ marginBottom: 10 }}>
          <Input
            prefix={<SearchOutlined style={{ color: '#1677ff' }} />}
            placeholder="Tìm theo Mã lớp học (VD: ATCB) hoặc Tên lớp..."
            allowClear
            size="large"
            value={tuKhoaLop}
            onChange={(e) => setTuKhoaLop(e.target.value)}
          />
        </div>
        <div
          style={{
            maxHeight: '56vh',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            overscrollBehavior: 'contain',
            paddingRight: 2,
          }}
        >
          {danhSachLopLoc.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Không tìm thấy lớp học phù hợp với từ khóa"
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {danhSachLopLoc.map((c: any) => {
                const cId = String(c.documentId || c.id);
                const isSelected = selectedClassIds.some((id) => String(id) === cId);
                return (
                  <div
                    key={cId}
                    onClick={() => toggleChonLop(cId)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: isSelected ? '1.5px solid #1677ff' : '1px solid #e5e7eb',
                      background: isSelected ? '#eff6ff' : '#fafafa',
                      cursor: 'pointer',
                      userSelect: 'none',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Checkbox checked={isSelected} style={{ marginTop: 2, pointerEvents: 'none' }} />
                    <div style={{ flex: 1, lineHeight: 1.45 }}>
                      {c.code && (
                        <Tag
                          color={isSelected ? 'blue' : 'default'}
                          style={{ marginRight: 6, marginBottom: 2, fontWeight: 600 }}
                        >
                          {c.code}
                        </Tag>
                      )}
                      <span
                        style={{
                          fontWeight: isSelected ? 600 : 500,
                          color: isSelected ? '#1d4ed8' : '#1f2937',
                          fontSize: 14,
                          wordBreak: 'break-word',
                        }}
                      >
                        {c.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Camera chụp ảnh */}
      <Modal
        title="Chụp ảnh học viên"
        open={isCameraOpen}
        onCancel={dongCamera}
        footer={null}
        width={isMobile ? '95%' : 520}
        centered
        destroyOnClose
      >
        <div style={{ textAlign: 'center' }}>
          <video ref={videoRef} autoPlay style={{ width: '100%', maxHeight: 400, borderRadius: 8 }} />
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          <div style={{ marginTop: 12 }}>
            <Button type="primary" icon={<CameraOutlined />} onClick={chupAnh} size="large">
              Chụp
            </Button>
            <Button style={{ marginLeft: 8 }} onClick={dongCamera}>
              Hủy
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
