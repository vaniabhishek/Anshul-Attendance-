import 'package:flutter/material.dart';
import '../data/auth_service.dart';

class PinLoginScreen extends StatefulWidget {
  const PinLoginScreen({
    super.key,
    required this.authService,
    required this.onLoginSuccess,
    this.statusNotice,
  });

  final AuthService authService;
  final void Function(AuthSession session) onLoginSuccess;
  final String? statusNotice;

  @override
  State<PinLoginScreen> createState() => _PinLoginScreenState();
}

class _PinLoginScreenState extends State<PinLoginScreen> {
  final _usernameController = TextEditingController(text: 'admin');
  String _pin = '';
  bool _loading = false;
  String? _error;

  void _appendDigit(String digit) {
    if (_pin.length >= 6 || _loading) return;
    setState(() {
      _pin += digit;
      _error = null;
    });
  }

  void _backspace() {
    if (_pin.isEmpty || _loading) return;
    setState(() {
      _pin = _pin.substring(0, _pin.length - 1);
    });
  }

  Future<void> _submit() async {
    if (_pin.length != 6) {
      setState(() => _error = 'Enter your 6-digit PIN');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = await widget.authService.loginWithPin(
        username: _usernameController.text,
        pin: _pin,
      );
      widget.onLoginSuccess(session);
    } catch (e) {
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _pin = '';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(20),
              ),
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.verified_user, size: 48, color: Color(0xFF2563EB)),
                    const SizedBox(height: 12),
                    Text(
                      'School Attendance App',
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Enter Teacher/Admin 6-digit PIN configured in Admin Panel',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Color(0xFF64748B)),
                    ),
                    if (widget.statusNotice != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF3C7),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          widget.statusNotice!,
                          style: const TextStyle(color: Color(0xFF92400E), fontSize: 13),
                        ),
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEE2E2),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          _error!,
                          style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 13),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    TextField(
                      controller: _usernameController,
                      decoration: const InputDecoration(
                        labelText: 'Username / Teacher ID / Mobile',
                        prefixIcon: Icon(Icons.person_outline),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(6, (idx) {
                        final filled = idx < _pin.length;
                        return Container(
                          width: 42,
                          height: 48,
                          margin: const EdgeInsets.symmetric(horizontal: 5),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: filled ? const Color(0xFFDBEAFE) : Colors.white,
                            border: Border.all(
                              color: filled ? const Color(0xFF2563EB) : const Color(0xFFCBD5E1),
                              width: 1.5,
                            ),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            filled ? '●' : '',
                            style: const TextStyle(fontSize: 20, color: Color(0xFF1E40AF)),
                          ),
                        );
                      }),
                    ),
                    const SizedBox(height: 18),
                    GridView.count(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      crossAxisCount: 3,
                      childAspectRatio: 1.65,
                      mainAxisSpacing: 10,
                      crossAxisSpacing: 10,
                      children: [
                        for (final d in ['1', '2', '3', '4', '5', '6', '7', '8', '9'])
                          OutlinedButton(
                            onPressed: () => _appendDigit(d),
                            child: Text(d, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                          ),
                        TextButton(
                          onPressed: () => setState(() => _pin = ''),
                          child: const Text('Clear'),
                        ),
                        OutlinedButton(
                          onPressed: () => _appendDigit('0'),
                          child: const Text('0', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                        ),
                        IconButton.outlined(
                          onPressed: _backspace,
                          icon: const Icon(Icons.backspace_outlined),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: _pin.length == 6 && !_loading ? _submit : null,
                        icon: const Icon(Icons.lock_open),
                        label: Text(_loading ? 'Signing In...' : 'Unlock App'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
