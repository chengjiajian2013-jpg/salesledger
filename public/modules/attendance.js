// SalesLedger - Attendance Controller (v1.1)

export function createAttendanceController({ api, dom, showToast }) {
  let currentYear = new Date().getFullYear();
  let currentMonth = new Date().getMonth() + 1;
  let attendanceData = [];

  // 初始化打卡视图
  function init() {
    const now = new Date();
    currentYear = now.getFullYear();
    currentMonth = now.getMonth() + 1;

    // 设置月份选择器
    if (dom.attendanceMonth) {
      dom.attendanceMonth.value = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
      dom.attendanceMonth.addEventListener('change', onMonthChange);
    }

    // 绑定月份导航按钮
    dom.attendancePrevMonth?.addEventListener('click', () => navigateMonth(-1));
    dom.attendanceNextMonth?.addEventListener('click', () => navigateMonth(1));

    // 绑定今日打卡按钮
    dom.attendanceCheckinBtn?.addEventListener('click', onTodayCheckin);

    loadAttendance();
  }

  // 月份改变事件
  function onMonthChange() {
    const [year, month] = dom.attendanceMonth.value.split('-').map(Number);
    currentYear = year;
    currentMonth = month;
    loadAttendance();
  }

  // 月份导航
  function navigateMonth(offset) {
    const date = new Date(currentYear, currentMonth - 1 + offset, 1);
    currentYear = date.getFullYear();
    currentMonth = date.getMonth() + 1;
    dom.attendanceMonth.value = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
    loadAttendance();
  }

  // 加载打卡记录
  async function loadAttendance() {
    try {
      const response = await api.listAttendance({ year: currentYear, month: currentMonth });
      attendanceData = response?.data || [];

      // 更新统计信息
      const count = attendanceData.length;
      const baseSalary = count * 400;
      dom.attendanceDaysCount.textContent = `${count} 天`;
      dom.attendanceBaseSalary.textContent = `¥${baseSalary.toLocaleString()}`;

      // 更新今日打卡按钮状态
      updateTodayButton();

      // 渲染日历
      renderCalendar();
    } catch (error) {
      console.error('[Attendance] Load failed:', error);
      showToast('加载打卡记录失败', 'error');
    }
  }

  // 更新今日打卡按钮状态
  function updateTodayButton() {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const isChecked = attendanceData.some(a => a.date === todayStr);

    if (dom.attendanceCheckinBtn) {
      if (isChecked) {
        dom.attendanceCheckinBtn.classList.add('attendance-checkin-btn--checked');
        dom.attendanceCheckinBtn.innerHTML = `
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>已打卡</span>
        `;
      } else {
        dom.attendanceCheckinBtn.classList.remove('attendance-checkin-btn--checked');
        dom.attendanceCheckinBtn.innerHTML = `
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>今日打卡</span>
        `;
      }
    }
  }

  // 今日打卡按钮点击
  async function onTodayCheckin() {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // 检查是否需要切换月份
    const todayYear = today.getFullYear();
    const todayMonth = today.getMonth() + 1;

    if (currentYear !== todayYear || currentMonth !== todayMonth) {
      currentYear = todayYear;
      currentMonth = todayMonth;
      dom.attendanceMonth.value = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
    }

    await onDayClick(todayStr);
  }

  // 渲染日历
  function renderCalendar() {
    const firstDay = new Date(currentYear, currentMonth - 1, 1);
    const lastDay = new Date(currentYear, currentMonth, 0);
    const daysInMonth = lastDay.getDate();
    const startWeekday = firstDay.getDay(); // 0=Sunday, 6=Saturday

    // 获取上个月的天数（填充开头）
    const prevMonthLastDay = new Date(currentYear, currentMonth - 1, 0).getDate();

    // 创建日历网格
    const days = [];

    // 上个月的日期（灰色）
    for (let i = startWeekday - 1; i >= 0; i--) {
      days.push({
        date: prevMonthLastDay - i,
        isCurrentMonth: false,
        dateStr: null,
      });
    }

    // 当前月的日期
    const checkedDates = new Set(attendanceData.map(a => a.date));
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      days.push({
        date: day,
        isCurrentMonth: true,
        dateStr,
        isChecked: checkedDates.has(dateStr),
        isToday: dateStr === todayStr,
      });
    }

    // 下个月的日期（填充结尾，凑足完整的周）
    const totalCells = Math.ceil(days.length / 7) * 7;
    for (let i = 1; i <= totalCells - days.length; i++) {
      days.push({
        date: i,
        isCurrentMonth: false,
        dateStr: null,
      });
    }

    // 渲染 HTML
    dom.attendanceCalendarDays.innerHTML = days.map(day => {
      const classes = ['calendar__day'];
      if (!day.isCurrentMonth) classes.push('calendar__day--other-month');
      if (day.isToday) classes.push('calendar__day--today');
      if (day.isChecked) classes.push('calendar__day--checked');

      const dataAttr = day.dateStr ? `data-date="${day.dateStr}"` : '';
      return `<div class="${classes.join(' ')}" ${dataAttr}>${day.date}</div>`;
    }).join('');

    // 绑定点击事件
    dom.attendanceCalendarDays.querySelectorAll('.calendar__day[data-date]').forEach(dayEl => {
      dayEl.addEventListener('click', () => onDayClick(dayEl.dataset.date));
    });
  }

  // 日期点击事件
  async function onDayClick(date) {
    const isChecked = attendanceData.some(a => a.date === date);

    if (isChecked) {
      // 删除打卡
      if (!confirm(`确定要删除 ${date} 的打卡记录吗？`)) return;

      try {
        await api.deleteAttendance(date);
        showToast('打卡记录已删除');
        loadAttendance();
      } catch (error) {
        console.error('[Attendance] Delete failed:', error);
        showToast(error.message || '删除失败', 'error');
      }
    } else {
      // 创建打卡
      try {
        await api.createAttendance({ date, note: '' });
        showToast('打卡成功');
        loadAttendance();
      } catch (error) {
        console.error('[Attendance] Create failed:', error);
        if (error.code === 'DUPLICATE_DATE') {
          showToast('该日期已打卡', 'error');
        } else {
          showToast(error.message || '打卡失败', 'error');
        }
      }
    }
  }

  return { init, loadAttendance };
}
