import 'package:flutter/material.dart';

/// Animated shimmer-pulse placeholder block with zero external dependencies.
class SkeletonBox extends StatefulWidget {
  final double? width;
  final double height;
  final BorderRadius borderRadius;

  const SkeletonBox({
    super.key,
    this.width,
    required this.height,
    this.borderRadius = const BorderRadius.all(Radius.circular(8)),
  });

  @override
  State<SkeletonBox> createState() => _SkeletonBoxState();
}

class _SkeletonBoxState extends State<SkeletonBox>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1100),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final baseColor = isDark ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0);
    final highlightColor =
        isDark ? const Color(0xFF334155) : const Color(0xFFF1F5F9);

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        return Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            borderRadius: widget.borderRadius,
            color: Color.lerp(baseColor, highlightColor, _controller.value),
          ),
        );
      },
    );
  }
}

/// Skeleton placeholder for list/card screens (students, teachers, leaves, rosters).
class SkeletonListLoader extends StatelessWidget {
  final int itemCount;
  final bool shrinkWrap;
  final bool showAvatar;
  final EdgeInsetsGeometry padding;

  const SkeletonListLoader({
    super.key,
    this.itemCount = 6,
    this.shrinkWrap = false,
    this.showAvatar = true,
    this.padding = const EdgeInsets.all(16),
  });

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      shrinkWrap: shrinkWrap,
      physics: shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      padding: padding,
      itemCount: itemCount,
      separatorBuilder: (_, __) => const SizedBox(height: 12),
      itemBuilder: (context, index) {
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Theme.of(context).cardColor,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: Theme.of(context).dividerColor.withValues(alpha: 0.2),
            ),
          ),
          child: Row(
            children: [
              if (showAvatar) ...[
                const SkeletonBox(
                  width: 42,
                  height: 42,
                  borderRadius: BorderRadius.all(Radius.circular(21)),
                ),
                const SizedBox(width: 12),
              ],
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SkeletonBox(width: 160, height: 14),
                    SizedBox(height: 8),
                    SkeletonBox(width: 110, height: 11),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              const SkeletonBox(
                width: 58,
                height: 26,
                borderRadius: BorderRadius.all(Radius.circular(13)),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Skeleton placeholder for the Teacher Monthly Calendar view.
class SkeletonCalendarLoader extends StatelessWidget {
  const SkeletonCalendarLoader({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              SkeletonBox(width: 82, height: 32, borderRadius: BorderRadius.all(Radius.circular(16))),
              SkeletonBox(width: 82, height: 32, borderRadius: BorderRadius.all(Radius.circular(16))),
              SkeletonBox(width: 82, height: 32, borderRadius: BorderRadius.all(Radius.circular(16))),
              SkeletonBox(width: 82, height: 32, borderRadius: BorderRadius.all(Radius.circular(16))),
            ],
          ),
          const SizedBox(height: 16),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: 35,
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 7,
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
            ),
            itemBuilder: (_, __) => const SkeletonBox(
              height: 40,
              borderRadius: BorderRadius.all(Radius.circular(8)),
            ),
          ),
        ],
      ),
    );
  }
}
