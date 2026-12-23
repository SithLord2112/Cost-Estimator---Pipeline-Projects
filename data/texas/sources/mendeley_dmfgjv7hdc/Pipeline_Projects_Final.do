***Pipeline Projects Do-File***

***IMPORTANT: Must have installed IVREG2 module in order to obtain all IV test results.
***Link:      https://ideas.repec.org/c/boc/bocode/s425401.html

clear all

***File location 
cd "C:\Users\user\Dropbox\Papers\IR Pipeline Construction"
use "C:\Users\user\Dropbox\Papers\IR Pipeline Construction\Pipeline_Projects.dta"

***For Reviewer/Reader (Code in appropriate file location)
*cd
*use

***Summary Statistics
summarize ce_adj, detail
summarize ca_adj if ca_adj>0, detail
summarize cap, detail
summarize mi, detail
summarize mi if mi>0, detail
summarize diam if diam>0, detail
summarize diam if(rg2==1 & mi>0), detail
summarize maop if rg2==1, detail
summarize maop if(rg2==1 & mi>0), detail
summarize hp, detail
summarize hp if hp>0, detail

***Correlation Between Estimated & Actual Costs
correlate ce_adj ca_adj
summarize var, detail
summarize pctvar, detail

***OLS Estimated Cost, Actual Cost, Capacity
reg ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

predict r_ce, residuals

reg ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp if rg1==1

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

predict r_ca, residuals

reg ln_cap g1 g2 ln_maop ln_diam ln_hp lng if rg2==1

predict r_cap, residuals

reg r_ce ln_cap r_cap if rg2==1

reg r_ca ln_cap r_cap if rg2==1

***2SLS Estimated & Actual Costs
ivregress 2sls ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_mi ln_hp (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg2==1, first

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

predict r_ce2, residuals

reg r_ce2 g1 g2 ln_maop ln_diam ln_hp lng

ivregress 2sls ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_mi ln_hp (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg3==1, first

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

predict r_ca2, residuals

reg r_ca2 g1 g2 ln_maop ln_diam ln_hp lng

***IVREG2 with Specification Tests
ivreg2 ln_ce_adj /// 
	g1 g2 west sw mw se ne ///
	y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
	ln_mi ln_hp (ln_cap = g1 g2 ///
	ln_maop ln_diam ln_hp lng) if rg2==1, ///
	robust endog(ln_cap) first

ivreg2 ln_ca_adj /// 
	g1 g2 west sw mw se ne ///
	y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
	ln_mi ln_hp (ln_cap = g1 g2 ///
	ln_maop ln_diam ln_hp lng) if rg2==1, ///
	robust endog(ln_cap) first
	

***Seemingly Unrelated Regressions

sureg (ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp) (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg2==1

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

sureg (ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp) (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg3==1

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

***3SLS Estimated & Actual Costs

reg3 (ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp) (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg2==1

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

reg3 (ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp) (ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg3==1

test ln_cap + ln_mi = 1

test ln_cap + ln_mi + ln_hp = 1

*** Translog specification

*** Project costs
gen ln_cap_sq = 0.5*ln_cap^2
gen ln_mi_sq = 0.5*ln_mi^2
gen ln_hp_sq = 0.5*ln_hp^2
gen cap_mi = 0.5*ln_cap*ln_mi
gen cap_hp = 0.5*ln_cap*ln_hp
gen mi_hp = 0.5*ln_mi*ln_hp

*** OLS Estimated, Actual Cost
reg ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp ///
ln_cap_sq ln_mi_sq ln_hp_sq cap_mi cap_hp mi_hp

reg ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp ///
ln_cap_sq ln_mi_sq ln_hp_sq cap_mi cap_hp mi_hp if rg1==1

*** Capacity
gen ln_diam_sq = 0.5*ln_diam^2
gen ln_maop_sq = 0.5*ln_maop^2
gen diam_maop = 0.5*ln_diam*ln_maop
gen diam_hp = 0.5*ln_diam*ln_hp
gen maop_hp = 0.5*ln_maop*ln_hp

reg ln_cap g1 g2 ln_maop ln_diam ln_hp ///
ln_diam_sq ln_maop_sq ln_hp_sq diam_maop diam_hp maop_hp lng if rg2==1
***Does not support using trans-log for capacity equation
***No meaningful improvement in explanatory power over Cobb-Douglas
***Slightly higher R-squared, but lower F-stat and no improvement in root MSE

*** SUR Estimated, Actual Costs
sureg (ln_ce_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp ///
ln_cap_sq ln_mi_sq ln_hp_sq cap_mi cap_hp mi_hp) ///
(ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg2==1

sureg (ln_ca_adj g1 g2 west sw mw se ne ///
y98 y99 y00 y01 y02 y03 y04 y05 y06 y07 y08 y09 y10 y11 y12 ///
ln_cap ln_mi ln_hp ///
ln_cap_sq ln_mi_sq ln_hp_sq cap_mi cap_hp mi_hp) ///
(ln_cap = g1 g2 ln_maop ln_diam ln_hp lng) if rg3==1
