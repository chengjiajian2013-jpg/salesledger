// SalesLedger - monthly statistics controller

// v1.1: 底薪从固定 8000 改为打卡制度（打卡天数 × 400）
// 历史数据（2026-08 之前）保持固定 8000，从 API 获取的 baseSalary 为准

export function buildMonthRanges(year) {
  return Array.from({ length: 12 }, (_, index) => {
    const monthNumber = index + 1;
    const month = String(monthNumber).padStart(2, '0');
    const lastDay = new Date(year, monthNumber, 0).getDate();
    return {
      year,
      month,
      start: `${year}-${month}-01`,
      end: `${year}-${month}-${String(lastDay).padStart(2, '0')}`,
    };
  });
}

export function createMonthlyStatsController({ api, dom, formatCurrency, showToast, onMonthSelected }) {
  function previousMonth(now = new Date()) {
    const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function bindReportExport() {
    if (!dom.exportReports || dom.exportReports.dataset?.bound === 'true') return;
    dom.exportReports.dataset.bound = 'true';
    dom.exportReports.addEventListener('click', () => {
      if (dom.reportMonth && !dom.reportMonth.value) dom.reportMonth.value = previousMonth();
      if (dom.reportLedger) dom.reportLedger.value = 'company';
      dom.reportModalOverlay?.classList.add('modal-overlay--open');
      dom.reportModalOverlay?.setAttribute('aria-hidden', 'false');
    });
    dom.reportCancel?.addEventListener('click', closeReportModal);
    dom.reportModalOverlay?.addEventListener('click', event => {
      if (event.target === dom.reportModalOverlay) closeReportModal();
    });
    dom.reportDownload?.addEventListener('click', async () => {
      const month = dom.reportMonth?.value || previousMonth();
      const ledger = dom.reportLedger?.value || 'company';
      dom.reportDownload.disabled = true;
      try {
        await api.downloadReport({ month, ledger });
        closeReportModal();
        showToast(`${ledger === 'company' ? '公司' : '个人'}报表已导出`);
      } catch (error) {
        console.error('[ReportExport]', error);
        showToast(error.message || '报表导出失败', 'error');
      } finally {
        dom.reportDownload.disabled = false;
      }
    });
  }

  function closeReportModal() {
    dom.reportModalOverlay?.classList.remove('modal-overlay--open');
    dom.reportModalOverlay?.setAttribute('aria-hidden', 'true');
  }

  async function loadMonthlyStats() {
    bindReportExport();
    const year = dom.yearFilter.value || new Date().getFullYear();
    const months = buildMonthRanges(Number(year));

    try {
      const results = await Promise.all(months.map(async month => {
        try {
          const [companyRes, personalRes] = await Promise.all([
            api.getSummary({ startDate: month.start, endDate: month.end, seller: 'company' }),
            api.getSummary({ startDate: month.start, endDate: month.end, seller: 'personal' }),
          ]);
          const company = companyRes.data || companyRes;
          const personal = personalRes.data || personalRes;
          return {
            ...month,
            companyProfit: company.totalProfit || 0,
            personalProfit: personal.totalProfit || 0,
            companyCount: company.transactionCount || 0,
            personalCount: personal.transactionCount || 0,
            baseSalary: company.baseSalary || 0,  // v1.1: 从 API 获取底薪
            attendanceDays: company.attendanceDays || 0,  // v1.1: 打卡天数
          };
        } catch {
          return {
            ...month,
            companyProfit: 0,
            personalProfit: 0,
            companyCount: 0,
            personalCount: 0,
            baseSalary: 0,
            attendanceDays: 0,
          };
        }
      }));
      renderMonthlyStats(results.reverse());
    } catch (error) {
      console.error('[MonthlyStats]', error);
      showToast('月度统计加载失败', 'error');
    }
  }

  function renderMonthlyStats(months) {
    if (!months || months.length === 0) {
      dom.monthlyList.innerHTML = '<div class="empty-state"><div class="empty-state__text">暂无数据</div></div>';
      return;
    }

    dom.monthlyList.innerHTML = months.map(month => {
      const companyTotal = month.companyProfit + month.baseSalary;  // v1.1: 使用 API 返回的底薪
      const totalIncome = companyTotal + month.personalProfit;
      const totalCount = month.companyCount + month.personalCount;
      if (totalCount === 0) return '';

      // v1.1: 显示打卡天数（如果有）
      const salaryDetail = month.attendanceDays > 0
        ? `底薪¥${month.baseSalary.toLocaleString()}（${month.attendanceDays}天 × ¥400）+ 利润${formatCurrency(month.companyProfit)}`
        : `底薪¥${month.baseSalary.toLocaleString()} + 利润${formatCurrency(month.companyProfit)}`;

      return `
        <div class="monthly-card" data-year="${month.year}" data-month="${month.month}">
          <div class="monthly-card__header">
            <div class="monthly-card__month">${month.year}年${parseInt(month.month)}月</div>
            <div class="monthly-card__count">${totalCount} 笔</div>
          </div>
          <div class="monthly-card__stats">
            <div class="monthly-card__stat">
              <div class="monthly-card__stat-label">公司收入</div>
              <div class="monthly-card__stat-value">${formatCurrency(companyTotal)}</div>
              <div class="monthly-card__stat-detail">${salaryDetail}</div>
            </div>
            <div class="monthly-card__stat">
              <div class="monthly-card__stat-label">个人收入</div>
              <div class="monthly-card__stat-value">${formatCurrency(month.personalProfit)}</div>
            </div>
            <div class="monthly-card__stat monthly-card__stat--profit">
              <div class="monthly-card__stat-label">总收入</div>
              <div class="monthly-card__stat-value">${formatCurrency(totalIncome)}</div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    dom.monthlyList.querySelectorAll('.monthly-card').forEach(card => {
      card.addEventListener('click', () => {
        onMonthSelected(`${card.dataset.year}-${card.dataset.month}`);
      });
    });
  }

  return { loadMonthlyStats, renderMonthlyStats };
}
