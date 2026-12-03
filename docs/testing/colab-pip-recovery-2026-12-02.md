# Khôi phục pip cho Colab — 02/12/2026

## Lỗi đã xác nhận

Người dùng chạy notebook hiện hành trên Google Colab, Python3.13.16. Cell3 báo DEPENDENCY_INSTALL_OR_IMPORT_FAILED; log gốc:

```text
/content/pj-flim-agent/venv/bin/python: No module named pip
```

Code cũ chỉ kiểm file venv/bin/python đã tồn tại trước khi gọi pip. Lần tạo venv dở dang có thể giữ file Python nhưng chưa có pip; chạy lại cell3 không khôi phục được.

## Cách tiếp tục phiên Colab hiện tại

Chạy dòng sau trong một ô Code mới. Lệnh đầu xác nhận Python đích nằm trong venv; pip của kernel sau đó cài pip25.3 vào đúng interpreter đích:

```python
import sys, subprocess; v = "/content/pj-flim-agent/venv/bin/python"; subprocess.run([v, "-I", "-c", "import sys; assert sys.prefix != sys.base_prefix, 'VENV_INVALID'"], check=True); subprocess.run([sys.executable, "-I", "-m", "pip", "--python", v, "install", "--disable-pip-version-check", "pip==25.3"], check=True)
```

Sau khi thành công, chạy lại cell3; chỉ tiếp tục cell4 khi kiểm dependency/import đạt. Lệnh sửa pip chưa chứng minh các dependency hoặc model/GPU đã đạt.

pip hỗ trợ --python để quản lý venv chưa có pip từ phiên bản22.3. [Tài liệu chính thức](https://pip.pypa.io/en/stable/topics/python-option/).

## Bản sửa trong project

- prepare_environment tạo venv bằng --without-pip để tránh phụ thuộc ensurepip lúc tạo.
- _ensure_private_pip kiểm sys.prefix đúng venv và khác sys.base_prefix trước khi cài gì.
- Kiểm pip thực tế; nếu thiếu, thử ensurepip trong venv. Khi ensurepip không có/thất bại, dùng pip kernel với --python và target rõ ràng để cài pip25.3.
- Xác minh pip chạy được sau bootstrap; kiểm trước khi tái sử dụng dependency stamp, kể cả imports còn tốt.
- Log được nối thêm qua các lần thử; lỗi có stage như pip-bootstrap, torch-install, requirements-install, pip-check, import-probe. Không trả raw exception/command/env chứa secret.
- Giữ dependency/model pins, venv/private process/pipe và kiểm imports thật. Không xóa venv, nới smoke hoặc bỏ kiểm GPU.
- Notebook đã rebuild; source/hash khớp. Mở bản local notebooks/movie-agent-colab.ipynb qua File → Upload notebook, chạy từ cell1 để nhận source mới.

## Kiểm thử

| Kiểm tra | Kết quả |
| --- | --- |
| Bootstrap contracts Python3.13.16 | 9/9 đạt, không installer/network trong unit tests |
| Tái hiện thực trên Python3.13.16 | Tạo venv --without-pip, xác nhận đúng lỗi No module named pip |
| Phục hồi ensurepip thực | Đạt, pip chạy lại trong venv |
| Nhánh ensurepip không có | Mô phỏng module không có; kernel pip --python thực cài pip25.3 thành công |
| Lệnh sửa một dòng cho người dùng | Đã chạy thực trên venv thiếu pip; thành công |
| Cách ly kernel | Base pip giữ nguyên; root container read-only trong kiểm phục hồi |
| Mạng khi phục hồi | Tắt; dùng wheel pip25.3 tải trước từ PyPI |
| Hồi quy Python3.12 | 143 test, 0failure/0error, 2skip widget tùy chọn |
| Static notebook Python3.13.16 | 10codecells/37bundlefiles/34Python sources, AST/hash/source/output sạch |

Hai kiểm widget bị skip do optional widget package không import được trong môi trường test cache; các kiểm phục hồi pip không skip. Bộ hồi quy dùng thư viện FAISS/ChatOllama thật với model/encoder/provider/Ollama-process fixtures; không coi kết quả fixture là inference thật.

Bằng chứng private: .local/colab-pip-fix/recovery-result.json, pip-recovery.log, contracts-result.json, contracts.log, reproduce.py. Tests mới ở apps/agent/tests/test_pip_bootstrap.py. Tái hiện thiếu ensurepip bằng interception đúng lệnh đó; các lệnh pip/venv còn lại chạy thật. Container Python3.13.16 độc lập, không phải runtime Google Colab.

## Phạm vi và giới hạn

Chưa xác nhận người dùng đã chạy lại cell3 thành công trên Colab. Chưa tải Qwen/E5, thử GPU Google, gọi provider, thay backend/database/website hoặc chạy lại frontend trong lượt này. Không tuyên bố notebook sẽ không gặp lỗi dependency/model khác. Acceptance vẫn chờ báo cáo thật theo [hướng dẫn](colab-acceptance-2026-11-25.md).

Nguồn: [pip --python](https://pip.pypa.io/en/stable/topics/python-option/), [Python3.13 venv](https://docs.python.org/3.13/library/venv.html).
