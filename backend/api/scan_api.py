import os
import time
import math
import hashlib
import platform
import subprocess
import json
import re
import sqlite3
from datetime import datetime, timedelta
from flask import Blueprint, request, jsonify
from api.auth_api import login_required
from models.quarantine import (
    add_quarantine_item, add_quarantine_batch, get_quarantine_items,
    get_quarantine_counts, update_quarantine_status, batch_update_quarantine
)
from config import DB_PATH

scan_bp = Blueprint('scan', __name__)

SYS = platform.system()  # 'Darwin' | 'Linux' | 'Windows'

SUSPICIOUS_EXTENSIONS = {'.exe', '.dll', '.bat', '.vbs', '.ps1', '.cmd', '.scr', '.pif', '.com', '.msi', '.jar', '.wsf', '.hta'}
SCRIPT_EXTENSIONS = {'.sh', '.py', '.rb', '.pl', '.php', '.js'}
DOUBLE_EXT_PATTERNS = re.compile(r'\.(jpg|png|pdf|doc|docx|txt)\.(exe|bat|cmd|vbs|ps1|scr|js)$', re.I)
SUSPICIOUS_NAMES = {'payload', 'exploit', 'hack', 'crack', 'keygen', 'trojan', 'backdoor', 'miner', 'ransom',
                    'mimikatz', 'metasploit', 'cobalt', 'nmap', 'sqlmap', 'hydra', 'netcat', 'nc.exe',
                    'pwdump', 'procdump', 'lazagne', 'bloodhound'}
RANSOMWARE_EXTENSIONS = {'.encrypted', '.locked', '.crypto', '.crypt', '.enc', '.locky', '.cerber',
                         '.zepto', '.thor', '.aaa', '.abc', '.zzz', '.micro', '.xxx', '.ttt',
                         '.odin', '.shit', '.pizda', '.wncry', '.wcry', '.wnry'}
SUSPICIOUS_PROCESS_KEYWORDS = {'miner', 'cryptonight', 'xmrig', 'stratum', 'coinhive', 'minergate',
                               'nicehash', 'ethminer', 'cgminer', 'bfgminer', 'nmap', 'sqlmap',
                               'hydra', 'metasploit', 'mimikatz', 'netcat', 'reverse_shell',
                               'bind_shell', 'keylogger', 'rat_server'}
HIGH_RISK_PORTS = {4444, 5555, 6666, 6667, 8888, 9999, 1337, 31337, 12345, 54321}
KNOWN_MALICIOUS_DIRS = {'Temp', 'tmp', 'AppData', '.cache', '.local/share/Trash'}


def _run_cmd(args, timeout=8):
    """Cross-platform subprocess helper that silently returns empty on failure."""
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return r.stdout.strip()
    except Exception:
        return ''


def _file_entropy(filepath, sample_size=8192):
    """Calculate Shannon entropy of a file to detect encrypted/packed content."""
    try:
        with open(filepath, 'rb') as f:
            data = f.read(sample_size)
        if not data:
            return 0.0
        freq = [0] * 256
        for byte in data:
            freq[byte] += 1
        length = len(data)
        entropy = 0.0
        for count in freq:
            if count > 0:
                p = count / length
                entropy -= p * math.log2(p)
        return round(entropy, 2)
    except Exception:
        return 0.0


def _collect_system_info():
    info = {
        'platform': SYS,
        'platform_version': platform.version(),
        'platform_release': platform.release(),
        'hostname': platform.node(),
        'architecture': platform.machine(),
        'processor': platform.processor(),
        'python_version': platform.python_version(),
    }
    try:
        if SYS == 'Darwin':
            ver = _run_cmd(['sw_vers', '-productVersion'], 3)
            if ver:
                info['os_version'] = ver
            mem = _run_cmd(['sysctl', '-n', 'hw.memsize'], 3)
            if mem:
                info['total_memory_gb'] = round(int(mem) / (1024**3), 1)
        elif SYS == 'Linux':
            try:
                with open('/proc/meminfo') as f:
                    for line in f:
                        if line.startswith('MemTotal'):
                            kb = int(line.split()[1])
                            info['total_memory_gb'] = round(kb / (1024**2), 1)
                            break
            except Exception:
                pass
            distro = _run_cmd(['lsb_release', '-d', '-s'], 3)
            if distro:
                info['os_version'] = distro
            elif os.path.isfile('/etc/os-release'):
                try:
                    with open('/etc/os-release') as f:
                        for line in f:
                            if line.startswith('PRETTY_NAME='):
                                info['os_version'] = line.split('=', 1)[1].strip().strip('"')
                                break
                except Exception:
                    pass
        elif SYS == 'Windows':
            info['os_version'] = platform.platform()
            wmic = _run_cmd(['wmic', 'ComputerSystem', 'get', 'TotalPhysicalMemory', '/value'], 5)
            for line in wmic.split('\n'):
                if 'TotalPhysicalMemory' in line:
                    val = line.split('=')[-1].strip()
                    if val.isdigit():
                        info['total_memory_gb'] = round(int(val) / (1024**3), 1)
    except Exception:
        pass
    try:
        if SYS == 'Windows':
            info['uptime'] = _run_cmd(['net', 'stats', 'workstation'], 3).split('\n')[0] if False else ''
        else:
            info['uptime'] = _run_cmd(['uptime'], 3)
    except Exception:
        pass
    return info


def _collect_network_connections():
    connections = []
    try:
        if SYS == 'Darwin':
            out = _run_cmd(['netstat', '-an', '-p', 'tcp'])
        elif SYS == 'Linux':
            out = _run_cmd(['ss', '-tunap'])
            if not out:
                out = _run_cmd(['netstat', '-tunap'])
        else:
            out = _run_cmd(['netstat', '-ano'])
        if not out:
            return connections
        lines = out.split('\n')
        skip = 2 if SYS != 'Linux' else 1
        for line in lines[skip:]:
            parts = line.split()
            if SYS == 'Windows' and len(parts) >= 4:
                connections.append({
                    'proto': parts[0],
                    'local_addr': parts[1],
                    'foreign_addr': parts[2],
                    'state': parts[3] if len(parts) > 3 else '',
                    'pid': parts[4] if len(parts) > 4 else '',
                })
            elif SYS == 'Linux' and len(parts) >= 5:
                connections.append({
                    'proto': parts[0],
                    'local_addr': parts[3] if len(parts) > 3 else '',
                    'foreign_addr': parts[4] if len(parts) > 4 else '',
                    'state': parts[1] if len(parts) > 1 else '',
                })
            elif len(parts) >= 4:
                connections.append({
                    'proto': parts[0],
                    'local_addr': parts[3] if len(parts) > 3 else '',
                    'foreign_addr': parts[4] if len(parts) > 4 else '',
                    'state': parts[5] if len(parts) > 5 else '',
                })
    except Exception:
        pass
    return connections


def _collect_processes():
    processes = []
    try:
        if SYS == 'Windows':
            out = _run_cmd(['tasklist', '/FO', 'CSV', '/NH'])
            for line in out.split('\n'):
                line = line.strip()
                if not line:
                    continue
                parts = [p.strip('"') for p in line.split('","')]
                if len(parts) >= 5:
                    mem_str = parts[4].replace(',', '').replace(' K', '').replace('\xa0', '')
                    processes.append({
                        'user': '',
                        'pid': parts[1],
                        'cpu': '0',
                        'mem': mem_str,
                        'command': parts[0][:200],
                    })
        else:
            out = _run_cmd(['ps', 'aux'])
            for line in out.split('\n')[1:]:
                parts = line.split(None, 10)
                if len(parts) >= 11:
                    processes.append({
                        'user': parts[0],
                        'pid': parts[1],
                        'cpu': parts[2],
                        'mem': parts[3],
                        'command': parts[10][:200],
                    })
    except Exception:
        pass
    return processes


def _collect_listening_ports():
    """Get all listening ports — supports macOS, Linux, Windows."""
    ports = []
    try:
        if SYS == 'Darwin':
            out = _run_cmd(['lsof', '-iTCP', '-sTCP:LISTEN', '-nP'])
            for line in out.split('\n')[1:]:
                parts = line.split()
                if len(parts) >= 9:
                    name, pid, addr = parts[0], parts[1], parts[8]
                    port_str = addr.rsplit(':', 1)[-1] if ':' in addr else ''
                    try:
                        port = int(port_str)
                    except ValueError:
                        port = 0
                    ports.append({'name': name, 'pid': pid, 'port': port, 'address': addr})
        elif SYS == 'Linux':
            out = _run_cmd(['ss', '-tlnp'])
            if not out:
                out = _run_cmd(['netstat', '-tlnp'])
            for line in out.split('\n')[1:]:
                parts = line.split()
                if len(parts) >= 4:
                    addr = parts[3]
                    port_str = addr.rsplit(':', 1)[-1] if ':' in addr else ''
                    try:
                        port = int(port_str)
                    except ValueError:
                        port = 0
                    proc = parts[6] if len(parts) > 6 else ''
                    pid_match = re.search(r'pid=(\d+)', proc)
                    pid = pid_match.group(1) if pid_match else ''
                    name_match = re.search(r'"([^"]+)"', proc)
                    name = name_match.group(1) if name_match else proc[:30]
                    ports.append({'name': name, 'pid': pid, 'port': port, 'address': addr})
        elif SYS == 'Windows':
            out = _run_cmd(['netstat', '-ano'])
            for line in out.split('\n'):
                parts = line.split()
                if len(parts) >= 4 and 'LISTENING' in line:
                    addr = parts[1]
                    port_str = addr.rsplit(':', 1)[-1] if ':' in addr else ''
                    try:
                        port = int(port_str)
                    except ValueError:
                        port = 0
                    pid = parts[-1] if parts[-1].isdigit() else ''
                    ports.append({'name': '', 'pid': pid, 'port': port, 'address': addr})
    except Exception:
        pass
    return ports


def _collect_startup_items():
    """Collect startup/launch items — supports macOS, Linux, Windows."""
    items = []
    try:
        if SYS == 'Darwin':
            launch_dirs = [
                os.path.expanduser('~/Library/LaunchAgents'),
                '/Library/LaunchAgents',
                '/Library/LaunchDaemons',
            ]
            for d in launch_dirs:
                if os.path.isdir(d):
                    for f in os.listdir(d):
                        if f.endswith('.plist'):
                            items.append({
                                'name': f,
                                'path': os.path.join(d, f),
                                'type': 'LaunchAgent' if 'Agent' in d else 'LaunchDaemon',
                            })
        elif SYS == 'Linux':
            systemd_dirs = ['/etc/systemd/system', os.path.expanduser('~/.config/systemd/user')]
            for d in systemd_dirs:
                if os.path.isdir(d):
                    try:
                        for f in os.listdir(d):
                            if f.endswith('.service'):
                                items.append({'name': f, 'path': os.path.join(d, f), 'type': 'systemd'})
                    except PermissionError:
                        pass
            xdg_autostart = os.path.expanduser('~/.config/autostart')
            if os.path.isdir(xdg_autostart):
                for f in os.listdir(xdg_autostart):
                    if f.endswith('.desktop'):
                        items.append({'name': f, 'path': os.path.join(xdg_autostart, f), 'type': 'autostart'})
            cron_out = _run_cmd(['crontab', '-l'], 3)
            if cron_out:
                for line in cron_out.split('\n'):
                    line = line.strip()
                    if line and not line.startswith('#'):
                        items.append({'name': line[:80], 'path': 'crontab', 'type': 'cron'})
            if os.path.isfile('/etc/rc.local'):
                items.append({'name': 'rc.local', 'path': '/etc/rc.local', 'type': 'rc.local'})
        elif SYS == 'Windows':
            startup_dirs = [
                os.path.join(os.environ.get('APPDATA', ''), r'Microsoft\Windows\Start Menu\Programs\Startup'),
                os.path.join(os.environ.get('PROGRAMDATA', r'C:\ProgramData'), r'Microsoft\Windows\Start Menu\Programs\Startup'),
            ]
            for d in startup_dirs:
                if os.path.isdir(d):
                    for f in os.listdir(d):
                        items.append({'name': f, 'path': os.path.join(d, f), 'type': 'Startup Folder'})
            wmic_out = _run_cmd(['wmic', 'startup', 'get', 'Name,Command,Location', '/format:csv'], 8)
            for line in wmic_out.split('\n'):
                parts = line.strip().split(',')
                if len(parts) >= 4 and parts[1]:
                    items.append({
                        'name': parts[2] if len(parts) > 2 else parts[1],
                        'path': parts[1],
                        'type': parts[3] if len(parts) > 3 else 'Registry',
                    })
            schtask_out = _run_cmd(['schtasks', '/Query', '/FO', 'CSV', '/NH'], 8)
            for line in schtask_out.split('\n')[:30]:
                parts = [p.strip('"') for p in line.strip().split('","')]
                if len(parts) >= 2 and parts[0]:
                    items.append({'name': parts[0], 'path': '', 'type': 'Scheduled Task'})
    except Exception:
        pass
    return items


def _check_hosts_file():
    if SYS == 'Windows':
        sys_root = os.environ.get('SystemRoot', r'C:\Windows')
        hosts_path = os.path.join(sys_root, 'System32', 'drivers', 'etc', 'hosts')
    else:
        hosts_path = '/etc/hosts'
    findings = []
    suspicious_kw = ['malware', 'hack', 'trojan', 'miner', 'phishing', 'botnet', 'c2', 'exploit']
    try:
        with open(hosts_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#'):
                    if any(kw in line.lower() for kw in suspicious_kw):
                        findings.append({
                            'category': 'file',
                            'risk_level': 'high',
                            'title': 'Hosts 文件异常条目',
                            'detail': f'可疑条目: {line[:80]}',
                            'path': hosts_path,
                        })
    except Exception:
        pass
    return findings


def _check_recent_file_changes(target_dir, minutes=30):
    """Detect rapid file changes that may indicate ransomware."""
    changed = []
    cutoff = time.time() - minutes * 60
    try:
        for root, dirs, files in os.walk(target_dir):
            for fname in files[:500]:
                fpath = os.path.join(root, fname)
                try:
                    st = os.stat(fpath)
                    if st.st_mtime > cutoff:
                        _, ext = os.path.splitext(fname)
                        changed.append({'name': fname, 'ext': ext.lower(), 'path': fpath, 'mtime': st.st_mtime, 'size': st.st_size})
                except Exception:
                    pass
    except Exception:
        pass
    return changed


def _check_ransomware_indicators(home_dir):
    """Check for ransomware-like behavior indicators."""
    findings = []
    doc_dirs = [
        os.path.join(home_dir, 'Documents'),
        os.path.join(home_dir, 'Desktop'),
        os.path.join(home_dir, 'Downloads'),
    ]

    ransom_ext_count = 0
    ransom_note_names = {'readme.txt', 'read_me.txt', 'how_to_decrypt.txt', 'decrypt_instructions.txt',
                         'help_decrypt.html', 'your_files.txt', 'recovery.txt', 'restore_files.txt'}

    for d in doc_dirs:
        if not os.path.isdir(d):
            continue
        try:
            for fname in os.listdir(d):
                fpath = os.path.join(d, fname)
                _, ext = os.path.splitext(fname)
                if ext.lower() in RANSOMWARE_EXTENSIONS:
                    ransom_ext_count += 1
                    findings.append({
                        'category': 'ransomware',
                        'risk_level': 'critical',
                        'title': f'疑似勒索加密文件: {fname}',
                        'detail': f'文件扩展名 {ext} 为已知勒索软件加密后缀',
                        'path': fpath[:200],
                    })
                if fname.lower() in ransom_note_names:
                    findings.append({
                        'category': 'ransomware',
                        'risk_level': 'critical',
                        'title': f'疑似勒索提示文件: {fname}',
                        'detail': '文件名匹配已知勒索软件赎金提示文件',
                        'path': fpath[:200],
                    })
        except Exception:
            pass

    for d in doc_dirs:
        recent = _check_recent_file_changes(d, minutes=60)
        renamed_count = sum(1 for f in recent if f['ext'] in RANSOMWARE_EXTENSIONS)
        if renamed_count > 5:
            findings.append({
                'category': 'ransomware',
                'risk_level': 'critical',
                'title': f'短时间大量文件被加密重命名',
                'detail': f'过去 60 分钟内 {d} 中有 {renamed_count} 个文件被改为勒索后缀',
                'path': d,
            })

    return findings, ransom_ext_count


def _check_web_attack_history():
    """Check existing analysis tasks and alerts for web attack activity."""
    result = {'total_tasks': 0, 'total_attacks': 0, 'high_risk_tasks': 0, 'recent_alerts': 0}
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        row = conn.execute('SELECT COUNT(*) as cnt FROM tasks').fetchone()
        result['total_tasks'] = row['cnt'] if row else 0

        row = conn.execute('SELECT SUM(attack_count) as total FROM tasks').fetchone()
        result['total_attacks'] = row['total'] or 0

        row = conn.execute("SELECT COUNT(*) as cnt FROM tasks WHERE risk_level IN ('high','critical')").fetchone()
        result['high_risk_tasks'] = row['cnt'] if row else 0

        cutoff = (datetime.now() - timedelta(hours=24)).strftime('%Y-%m-%d %H:%M:%S')
        row = conn.execute("SELECT COUNT(*) as cnt FROM alerts WHERE created_at > ?", (cutoff,)).fetchone()
        result['recent_alerts'] = row['cnt'] if row else 0

        conn.close()
    except Exception:
        pass
    return result


def _scan_directory(target_dir, scan_type='quick'):
    findings = []
    scanned = 0
    max_files = 800 if scan_type == 'quick' else 5000

    for root, dirs, files in os.walk(target_dir):
        for fname in files:
            if scanned >= max_files:
                return findings, scanned
            scanned += 1
            fpath = os.path.join(root, fname)
            _, ext = os.path.splitext(fname)
            risk = None
            detail = ''

            if ext.lower() in SUSPICIOUS_EXTENSIONS:
                risk = 'medium'
                detail = f'可疑可执行文件类型 ({ext})'

            if DOUBLE_EXT_PATTERNS.search(fname):
                risk = 'high'
                detail = f'双扩展名伪装文件 ({fname})'

            name_lower = fname.lower()
            for kw in SUSPICIOUS_NAMES:
                if kw in name_lower:
                    risk = 'high'
                    detail = f'文件名包含可疑关键词 "{kw}"'
                    break

            if fname.startswith('.') and ext.lower() in SUSPICIOUS_EXTENSIONS:
                risk = 'high'
                detail = f'隐藏可执行文件 ({fname})'

            if ext.lower() in RANSOMWARE_EXTENSIONS:
                risk = 'critical'
                detail = f'疑似勒索加密文件后缀 ({ext})'

            for sd in KNOWN_MALICIOUS_DIRS:
                if sd in root:
                    if risk and risk != 'critical':
                        risk = 'high'
                        detail += f'；位于可疑目录 {sd}'
                    break

            try:
                stat = os.stat(fpath)
                if stat.st_size == 0 and ext.lower() in SUSPICIOUS_EXTENSIONS:
                    risk = risk or 'medium'
                    detail = '空可执行文件（可能为占位木马）'
                elif stat.st_size > 50 * 1024 * 1024 and ext.lower() in SUSPICIOUS_EXTENSIONS:
                    risk = risk or 'medium'
                    detail = f'异常大可执行文件 ({stat.st_size // 1024 // 1024}MB)'

                if risk and ext.lower() in SUSPICIOUS_EXTENSIONS and stat.st_size > 0:
                    entropy = _file_entropy(fpath)
                    if entropy > 7.5:
                        risk = 'high'
                        detail += f'；文件熵值 {entropy}（高度加密/压缩）'
            except Exception:
                pass

            if risk:
                findings.append({
                    'category': 'file',
                    'risk_level': risk,
                    'title': fname,
                    'detail': detail,
                    'path': fpath[:200],
                })

    return findings, scanned


def _run_checkup():
    items = []
    checks = []

    # 1. 系统信息
    sys_info = _collect_system_info()
    mem_info = f"，内存 {sys_info.get('total_memory_gb', '?')}GB" if 'total_memory_gb' in sys_info else ''
    checks.append({
        'name': '系统信息采集',
        'status': 'pass',
        'detail': f"{sys_info['platform']} {sys_info.get('os_version', sys_info.get('platform_release', ''))} {sys_info['architecture']}{mem_info}"
    })

    # 2. 网络连接检查
    connections = _collect_network_connections()
    established = [c for c in connections if c.get('state') == 'ESTABLISHED']
    conn_status = 'pass'
    conn_detail = f'活跃连接 {len(connections)} 个，已建立 {len(established)} 个'
    if len(connections) > 80:
        conn_status = 'warning'
        conn_detail += '，连接数偏多'
    checks.append({'name': '网络连接检查', 'status': conn_status, 'detail': conn_detail})

    # 3. 异常端口监听
    ports = _collect_listening_ports()
    risky_ports = [p for p in ports if p['port'] in HIGH_RISK_PORTS]
    if risky_ports:
        checks.append({
            'name': '端口监听检查',
            'status': 'danger',
            'detail': f'发现 {len(risky_ports)} 个高危端口监听: {", ".join(str(p["port"]) for p in risky_ports[:5])}'
        })
        for p in risky_ports[:5]:
            items.append({
                'category': 'connection',
                'risk_level': 'high',
                'title': f'高危端口监听: {p["port"]}',
                'detail': f'进程 {p["name"]} (PID {p["pid"]}) 监听 {p["address"]}',
                'path': '',
            })
    else:
        checks.append({'name': '端口监听检查', 'status': 'pass', 'detail': f'共 {len(ports)} 个监听端口，未发现高危端口'})

    # 4. 进程检查
    processes = _collect_processes()
    high_cpu = [p for p in processes if float(p.get('cpu', 0)) > 50]
    suspicious_procs = []
    for p in processes:
        cmd = p.get('command', '').lower()
        for kw in SUSPICIOUS_PROCESS_KEYWORDS:
            if kw in cmd:
                suspicious_procs.append((p, kw))
                break

    proc_status = 'pass'
    proc_detail = f'共 {len(processes)} 个进程'
    if suspicious_procs:
        proc_status = 'danger'
        proc_detail += f'，发现 {len(suspicious_procs)} 个可疑进程'
        for p, kw in suspicious_procs[:5]:
            items.append({
                'category': 'process',
                'risk_level': 'critical',
                'title': f'可疑进程: {p["command"][:60]}',
                'detail': f'PID {p["pid"]}，匹配关键词 "{kw}"，CPU {p["cpu"]}%',
                'path': '',
            })
    elif high_cpu:
        proc_status = 'warning'
        proc_detail += f'，{len(high_cpu)} 个进程 CPU 占用超 50%'
        for p in high_cpu[:3]:
            items.append({
                'category': 'process',
                'risk_level': 'medium',
                'title': f'高 CPU 进程: {p["command"][:60]}',
                'detail': f'PID {p["pid"]}，CPU {p["cpu"]}%，MEM {p["mem"]}%',
                'path': '',
            })
    else:
        proc_detail += '，无异常'
    checks.append({'name': '进程安全检查', 'status': proc_status, 'detail': proc_detail})

    # 5. 启动项检查
    startup_items = _collect_startup_items()
    suspicious_startup = []
    for item in startup_items:
        name_lower = item['name'].lower()
        for kw in SUSPICIOUS_NAMES:
            if kw in name_lower:
                suspicious_startup.append(item)
                break
    if suspicious_startup:
        checks.append({
            'name': '启动项检查',
            'status': 'warning',
            'detail': f'共 {len(startup_items)} 个启动项，{len(suspicious_startup)} 个可疑'
        })
        for s in suspicious_startup[:5]:
            items.append({
                'category': 'file',
                'risk_level': 'high',
                'title': f'可疑启动项: {s["name"][:60]}',
                'detail': f'类型 {s["type"]}',
                'path': s['path'][:200],
            })
    else:
        checks.append({'name': '启动项检查', 'status': 'pass', 'detail': f'共 {len(startup_items)} 个启动项，未发现异常'})

    # 6. Hosts 文件检查
    hosts_findings = _check_hosts_file()
    if hosts_findings:
        checks.append({'name': 'Hosts 文件检查', 'status': 'danger', 'detail': f'发现 {len(hosts_findings)} 条可疑条目'})
        items.extend(hosts_findings)
    else:
        checks.append({'name': 'Hosts 文件检查', 'status': 'pass', 'detail': '未发现异常'})

    # 7. 关键目录文件扫描
    home = os.path.expanduser('~')
    quick_dirs = [os.path.join(home, 'Downloads'), os.path.join(home, 'Desktop')]
    if SYS == 'Windows':
        temp_dir = os.environ.get('TEMP', os.path.join(home, 'AppData', 'Local', 'Temp'))
        quick_dirs.append(temp_dir)
    file_findings = []
    total_scanned = 0
    for d in quick_dirs:
        if os.path.isdir(d):
            f, s = _scan_directory(d, 'quick')
            file_findings.extend(f)
            total_scanned += s

    if file_findings:
        critical_files = sum(1 for f in file_findings if f['risk_level'] in ('critical', 'high'))
        status = 'danger' if critical_files > 0 else 'warning'
        checks.append({
            'name': '关键目录文件扫描',
            'status': status,
            'detail': f'扫描 {total_scanned} 文件，发现 {len(file_findings)} 个可疑（{critical_files} 个高危）'
        })
        items.extend(file_findings[:30])
    else:
        checks.append({'name': '关键目录文件扫描', 'status': 'pass', 'detail': f'扫描 {total_scanned} 文件，未发现异常'})

    # 8. 勒索行为检测
    ransom_findings, ransom_count = _check_ransomware_indicators(home)
    if ransom_findings:
        checks.append({
            'name': '勒索行为检测',
            'status': 'danger',
            'detail': f'发现 {len(ransom_findings)} 个勒索风险指标（{ransom_count} 个加密后缀文件）'
        })
        items.extend(ransom_findings[:10])
    else:
        checks.append({'name': '勒索行为检测', 'status': 'pass', 'detail': '未检测到勒索加密文件或批量文件变动'})

    # 9. Web 攻击行为检查（基于已有数据库）
    web_stats = _check_web_attack_history()
    if web_stats['high_risk_tasks'] > 0 or web_stats['recent_alerts'] > 10:
        web_status = 'warning'
        web_detail = f'{web_stats["total_tasks"]} 个分析任务，{web_stats["total_attacks"]} 次攻击，{web_stats["high_risk_tasks"]} 个高危任务，近 24h {web_stats["recent_alerts"]} 条告警'
    elif web_stats['total_tasks'] > 0:
        web_status = 'pass'
        web_detail = f'{web_stats["total_tasks"]} 个分析任务，{web_stats["total_attacks"]} 次攻击检出，风险可控'
    else:
        web_status = 'pass'
        web_detail = '暂无分析任务数据，建议上传日志进行检测'
    checks.append({'name': 'Web 攻击行为检查', 'status': web_status, 'detail': web_detail})

    # 10. 最近文件变动检测
    doc_dir = os.path.join(home, 'Documents')
    if os.path.isdir(doc_dir):
        recent_changes = _check_recent_file_changes(doc_dir, minutes=30)
        if len(recent_changes) > 50:
            checks.append({
                'name': '文件变动监控',
                'status': 'warning',
                'detail': f'过去 30 分钟内 Documents 目录有 {len(recent_changes)} 个文件变动，频率偏高'
            })
        else:
            checks.append({
                'name': '文件变动监控',
                'status': 'pass',
                'detail': f'过去 30 分钟内 Documents 目录有 {len(recent_changes)} 个文件变动，正常'
            })
    else:
        checks.append({'name': '文件变动监控', 'status': 'pass', 'detail': 'Documents 目录正常'})

    danger_count = sum(1 for c in checks if c['status'] == 'danger')
    warning_count = sum(1 for c in checks if c['status'] == 'warning')
    score = max(0, 100 - danger_count * 15 - warning_count * 6 - len(items) * 2)

    return {
        'score': score,
        'checks': checks,
        'findings': items,
        'system_info': sys_info,
        'stats': {
            'total_checks': len(checks),
            'passed': sum(1 for c in checks if c['status'] == 'pass'),
            'warnings': warning_count,
            'dangers': danger_count,
            'connections': len(connections),
            'processes': len(processes),
            'ports_listened': len(ports),
            'startup_items': len(startup_items),
            'files_scanned': total_scanned,
        }
    }


@scan_bp.route('/checkup', methods=['POST'])
@login_required
def security_checkup():
    start = time.time()
    result = _run_checkup()
    result['duration_ms'] = int((time.time() - start) * 1000)

    username = request.current_user
    if result['findings']:
        batch = []
        for f in result['findings'][:50]:
            batch.append({**f, 'username': username, 'source': 'checkup'})
        add_quarantine_batch(batch)

    return jsonify({'status': 'success', 'data': result})


@scan_bp.route('/scan', methods=['POST'])
@login_required
def run_scan():
    body = request.get_json() or {}
    scan_type = body.get('scan_type', 'quick')
    custom_path = body.get('path', '')
    username = request.current_user

    start = time.time()
    findings = []
    total_scanned = 0
    home = os.path.expanduser('~')

    if scan_type == 'quick':
        dirs = [os.path.join(home, 'Downloads'), os.path.join(home, 'Desktop'), os.path.join(home, 'Documents')]
        if SYS == 'Windows':
            dirs.append(os.environ.get('TEMP', os.path.join(home, 'AppData', 'Local', 'Temp')))
    elif scan_type == 'full':
        dirs = [home]
    elif scan_type == 'custom' and custom_path:
        dirs = [custom_path] if os.path.isdir(custom_path) else []
    else:
        dirs = [os.path.join(home, 'Downloads')]

    for d in dirs:
        if os.path.isdir(d):
            f, s = _scan_directory(d, scan_type)
            findings.extend(f)
            total_scanned += s

    connections = _collect_network_connections()
    established = [c for c in connections if c.get('state') == 'ESTABLISHED']
    for c in established:
        foreign = c.get('foreign_addr', '')
        if foreign:
            port_str = foreign.rsplit('.', 1)[-1] if '.' in foreign else foreign.rsplit(':', 1)[-1]
            try:
                port = int(port_str)
                if port in HIGH_RISK_PORTS:
                    findings.append({
                        'category': 'connection',
                        'risk_level': 'high',
                        'title': f'可疑外连端口: {foreign}',
                        'detail': f'已建立连接到高危端口 {port}',
                        'path': '',
                    })
            except ValueError:
                pass

    processes = _collect_processes()
    for p in processes:
        cmd = p.get('command', '').lower()
        for kw in SUSPICIOUS_PROCESS_KEYWORDS:
            if kw in cmd:
                findings.append({
                    'category': 'process',
                    'risk_level': 'critical',
                    'title': f'可疑进程: {p["command"][:60]}',
                    'detail': f'PID {p["pid"]}，匹配关键词 "{kw}"',
                    'path': '',
                })
                break

    ransom_findings, _ = _check_ransomware_indicators(home)
    findings.extend(ransom_findings)

    if findings:
        batch = []
        for f in findings[:50]:
            batch.append({**f, 'username': username, 'source': 'scan'})
        add_quarantine_batch(batch)

    duration_ms = int((time.time() - start) * 1000)

    critical = sum(1 for f in findings if f['risk_level'] == 'critical')
    high = sum(1 for f in findings if f['risk_level'] == 'high')
    medium = sum(1 for f in findings if f['risk_level'] == 'medium')
    low = sum(1 for f in findings if f['risk_level'] == 'low')

    return jsonify({
        'status': 'success',
        'data': {
            'scan_type': scan_type,
            'files_scanned': total_scanned,
            'processes_checked': len(processes),
            'connections_checked': len(connections),
            'total_findings': len(findings),
            'findings': findings[:100],
            'risk_summary': {'critical': critical, 'critical_high': critical + high, 'medium': medium, 'low': low},
            'duration_ms': duration_ms,
        }
    })


@scan_bp.route('/collector-report', methods=['POST'])
@login_required
def collector_report():
    body = request.get_json() or {}
    username = request.current_user
    events = body.get('events', [])

    items = []
    for ev in events[:100]:
        items.append({
            'username': username,
            'category': ev.get('category', 'file'),
            'risk_level': ev.get('risk_level', 'medium'),
            'title': ev.get('title', '未知事件'),
            'detail': ev.get('detail', ''),
            'path': ev.get('path', ''),
            'source': 'collector',
        })

    if items:
        add_quarantine_batch(items)

    return jsonify({'status': 'success', 'received': len(items)})


@scan_bp.route('/quarantine', methods=['GET'])
@login_required
def list_quarantine():
    username = request.current_user
    status_filter = request.args.get('status')
    category_filter = request.args.get('category')
    limit = int(request.args.get('limit', 100))
    offset = int(request.args.get('offset', 0))
    items = get_quarantine_items(username, status_filter, category_filter, limit, offset)
    return jsonify({'status': 'success', 'data': items})


@scan_bp.route('/quarantine/counts', methods=['GET'])
@login_required
def quarantine_counts():
    username = request.current_user
    counts = get_quarantine_counts(username)
    return jsonify({'status': 'success', 'data': counts})


@scan_bp.route('/quarantine/<int:item_id>/status', methods=['PUT'])
@login_required
def change_quarantine_status(item_id):
    body = request.get_json() or {}
    new_status = body.get('status', 'quarantined')
    username = request.current_user
    update_quarantine_status(item_id, username, new_status)
    return jsonify({'status': 'success'})


@scan_bp.route('/quarantine/batch-status', methods=['PUT'])
@login_required
def batch_quarantine_status():
    body = request.get_json() or {}
    ids = body.get('ids', [])
    new_status = body.get('status', 'quarantined')
    username = request.current_user
    if ids:
        batch_update_quarantine(ids, username, new_status)
    return jsonify({'status': 'success'})
